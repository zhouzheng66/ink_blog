import { readFile } from 'node:fs/promises';
import { digest } from '../release/files.mjs';
import { writeJSON } from '../ai/settings.mjs';

// 不保存地址、日志、命令、模型回复或审批。相同目标、阶段和脱敏错误才共享记录。
export function failureKey(config, step, category, detail) {
  const normalized = detail.replace(/\b[0-9a-f]{12,}\b|\b\d{5,}\b/gi, '#').trim();
  return digest(JSON.stringify([config.host, config.dir, config.origin, config.sshRevision, config.ip, step, category, normalized]));
}

export function deploymentKnowledge(file = '.ink/deployment-knowledge.json') {
  async function read() {
    try {
      const value = JSON.parse(await readFile(file, 'utf8'));
      if (value.version !== 1 || !Array.isArray(value.records)) throw Error('知识库格式错误');
      return value.records;
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  }
  return {
    async lookup(key) {
      const records = await read();
      return records.find(item => item?.key === key)?.steps;
    },
    async save(entries) {
      if (!entries.length) return;
      let records = await read();
      for (const entry of entries) {
        const old = records.find(item => item?.key === entry.key);
        const successes = Number.isSafeInteger(old?.successes) &&
          JSON.stringify(old.steps) === JSON.stringify(entry.steps) ? old.successes : 0;
        records = records.filter(item => item?.key !== entry.key);
        records.unshift({ ...entry, successes: successes + 1, verifiedAt: new Date().toISOString() });
      }
      await writeJSON(file, { version: 1, records: records.slice(0, 80) });
    },
  };
}
