// Mac 独立版可以与旧项目同时运行。只在两组固定的回环端口间选择。
export function localEndpoints(standalone) {
  const offset = standalone ? 10000 : 0;
  const service = base => {
    const port = base + offset;
    return { port, origin: 'http://127.0.0.1:' + port };
  };
  return { blog: service(4321), studio: service(4322), preview: service(4334), wall: service(4335) };
}

export const local = localEndpoints(typeof process !== 'undefined' && process.env.INK_MAC_STANDALONE === '1');
