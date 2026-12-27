#!/usr/bin/env node
// OpenSSH 的独立回调进程。通过当前操作的私有本机套接字读取一次应答。
import { connect } from 'node:net';

const socket = connect(process.env.INK_PROMPT_SOCKET);
socket.setTimeout(5000, () => socket.destroy());
socket.on('error', () => { process.exitCode = 1; });
socket.write(JSON.stringify(process.argv[2]) + '\n');
socket.pipe(process.stdout);
