import assert from 'node:assert/strict';

// 模拟已装 Nginx 的独立站点目录，让其他部署测试集中验证自身的操作顺序。
export function fakeNginx(execute) {
  return async (bin, args, options) => {
    const command = args.at(-1);
    if (bin === 'ssh' && command.includes('# ink-nginx:inspect')) {
      assert.equal(options.onOutput, undefined, 'nginx -T 的配置内容不能写进部署日志');
      return { stdout: 'yes yes yes no\n# configuration file /etc/nginx/nginx.conf:\nhttp { include /etc/nginx/conf.d/*.conf; }\n\n' };
    }
    if (bin === 'ssh' && command.includes('# ink-nginx:apply')) return { stdout: 'unchanged\n' };
    return execute(bin, args, options);
  };
}
