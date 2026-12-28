// 独立版创作台和像素墙共用第二组端口，避免跳到同时运行的源码项目。
const offset = location.port === '14322' || location.port === '14335' ? 10000 : 0;

export function localURL(port, path = '/') {
  return 'http://127.0.0.1:' + (port + offset) + path;
}

export const articleURL = slug => localURL(4321, '/posts/' + slug + '/');
