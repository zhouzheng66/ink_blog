import { createDeploymentLog } from './deployment-log.mjs';
import { sshProfiles } from './ssh-profile.mjs';
import { ssh } from './transport.mjs';
import { systemTool, windowsTransfer } from './windows.mjs';
import { execFile } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const helper = fileURLToPath(new URL('./askpass.mjs', import.meta.url));
let session, timer;
const identity = ({ host, origin, dir, sshRevision, ip }) => JSON.stringify([host, origin, dir, sshRevision, ip]);

export function remember(config, password) {
  clearTimeout(timer);
  session = undefined;
  if (!password) return;
  session = { key: identity(config), password };
  timer = setTimeout(() => { session = undefined; }, 30 * 60_000);
  timer.unref();
}

export function hasPassword(config) {
  return Boolean(config && session?.key === identity(config));
}

// 脱敏器随任务创建，不向状态接口返回密码。
export function deploymentLog(config) {
  return createDeploymentLog(config, hasPassword(config) ? [session.password] : []);
}

// 首次见到的主机只展示指纹。用户核对后，第二次连接须匹配同一指纹。
export function answerPrompt(prompt, password, trusted) {
  const fingerprint = prompt.match(/key fingerprint is:? (SHA256:[A-Za-z0-9+/]{43})/)?.[1];
  if (fingerprint && prompt.includes('continue connecting')) {
    return fingerprint === trusted ? { answer: 'yes' } : { fingerprint, answer: 'no' };
  }
  if (/^[^\r\n]+'s password:\s*$/i.test(prompt)) return { answer: password };
  return { answer: '' };
}

async function withPrompts(password, trusted, run) {
  const folder = await mkdtemp('/tmp/ink-ssh-');
  const path = join(folder, 'prompt');
  let fingerprint;
  const server = createServer(socket => {
    socket.on('error', () => socket.destroy());
    socket.setTimeout(5000, () => socket.destroy());
    let line = '';
    socket.setEncoding('utf8').on('data', chunk => {
      line += chunk;
      if (line.length > 16000) return socket.destroy();
      if (!line.endsWith('\n')) return;
      try {
        const reply = answerPrompt(JSON.parse(line), password, trusted);
        fingerprint ||= reply.fingerprint;
        socket.end(reply.answer + '\n');
      } catch { socket.destroy(); }
    });
  });
  try {
    await new Promise((ok, fail) => server.once('error', fail).listen(path, ok));
    return await run({
      ...process.env, PATH: dirname(process.execPath) + ':' + process.env.PATH,
      SSH_ASKPASS: helper, SSH_ASKPASS_REQUIRE: 'force', INK_PROMPT_SOCKET: path,
    });
  } catch (error) {
    if (fingerprint) throw Object.assign(Error('请核对首次连接的 SSH 主机指纹'), { fingerprint });
    throw error;
  } finally {
    server.close();
    await rm(folder, { recursive: true, force: true });
  }
}

function promptArguments(bin, args, password, ask) {
  const flags = ['-o', 'BatchMode=no', '-o', 'NumberOfPasswordPrompts=1',
    '-o', 'PreferredAuthentications=' + (password ? 'publickey,password' : 'publickey'),
    '-o', 'FingerprintHash=sha256', '-o', 'StrictHostKeyChecking=' + (ask ? 'ask' : 'yes'),
    '-o', 'ConnectTimeout=10'];
  if (bin === 'ssh') return [...flags, ...args.slice(ssh.length)];
  const argv = [...args];
  const index = argv.indexOf('-e') + 1;
  argv[index] = argv[index].replace(ssh.join(' '), flags.join(' '));
  return argv;
}

export function connection(config, trusted, profiles = sshProfiles) {
  const password = hasPassword(config) ? session.password : '';
  let first = trusted !== undefined;
  return async (bin, args, options) => {
    // 复核别名，防止目标变化后把旧会话的密码或站点内容传给另一台服务器。
    if (config.sshAlias) await profiles.verify(config);
    if (bin !== 'ssh' && bin !== 'rsync') throw Error('不支持的传输方式');
    const windows = process.platform === 'win32';
    const ask = first && bin === 'ssh';
    // 系统 OpenSSH 只使用已信任主机和密钥。Windows 密码仅通过 stdin 提供给 sudo。
    const transport = windows ? await windowsTransfer(bin, args) : { bin, args };
    const run = async env => {
      const { onOutput, sensitive, ...limits } = options || {};
      const argv = env ? promptArguments(bin, args, password, ask) : transport.args;
      const task = execute(systemTool(transport.bin), argv,
        { ...limits, env, cwd: transport.cwd, windowsHide: true });
      if (onOutput && !sensitive) {
        for (const stream of ['stdout', 'stderr']) {
          task.child[stream]?.setEncoding('utf8').on('data', chunk => onOutput(chunk, stream));
        }
      }
      // 仅固定的远端 sudo 包装函数读取标准输入，密码不会进入命令行。
      const sudo = bin === 'ssh' && argv.at(-1).includes('ink_admin()');
      task.child.stdin?.on('error', () => {}).end(sudo && password ? password + '\n' : '');
      return task;
    };
    try {
      if (windows || (!password && !ask)) return await run(undefined);
      const result = await withPrompts(password, trusted, run);
      first = false;
      return result;
    } catch (error) {
      if (error.fingerprint) throw error;
      const detail = error.stderr || (!options?.sensitive && error.stdout) || '';
      if (windows && error.code === 'ENOENT')
        throw Error('找不到系统 OpenSSH 工具，请检查 Windows 可选功能中的 OpenSSH 客户端。');
      if (error.code === 'ENOENT') throw Error('本机未找到 ' + bin + '，请先检查安装路径。');
      if (windows && /Host key verification failed/i.test(detail) && !/HOST IDENTIFICATION HAS CHANGED/i.test(detail))
        throw Error('请先在 PowerShell 中用系统 ssh 连接此主机，独立核对并确认主机指纹后重试。');
      if (windows && /Permission denied .*publickey|Permission denied .*password/i.test(detail))
        throw Error('SSH 登录失败，请检查用户名和系统 OpenSSH 私钥或 ssh-agent。Windows 密码栏仅用于 sudo。');
      if (/Permission denied .*publickey|Permission denied .*password/i.test(detail))
        throw Error('SSH 登录失败，请检查用户名、本机私钥或重新填写服务器密码。');
      if (/sudo:|sudo password/i.test(detail))
        throw Error('需要管理员权限。请使用 root、免密 sudo，或在密码栏填写该用户的 sudo 密码。');
      if (/HOST IDENTIFICATION HAS CHANGED/i.test(detail))
        throw Error('SSH 主机指纹已变更，已停止连接。请先独立核对服务器身份。');
      const message = createDeploymentLog(config, [password]).redact(detail).slice(-700);
      if (error.killed) throw Error('连接或安装超时。' + message);
      throw Error(message || (windows ? '无法连接服务器，请检查 Windows OpenSSH 和 SCP。' : '无法连接服务器，请检查 SSH 和 rsync。'));
    }
  };
}
