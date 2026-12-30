import { z } from 'zod';
import { parseManifest, backupKind } from './backup/manifest.mjs';

const fields = z.object({
  author: z.string().max(60), name: z.string().max(80), bio: z.string().max(300),
  now: z.string().max(180), gender: z.enum(['male', 'female']),
});
const draft = z.object({ fields, manualName: z.boolean(), original: fields });

// 这里只检查备份清单。文件预检、恢复到副本和正式切换由后续迁移流程处理。
export function inspectBackup({ manifest }) {
  const { files, version } = parseManifest(manifest);
  return {
    version, count: files.length,
    posts: files.filter(item => backupKind(item.path) === 'post').length,
  };
}

export function onboardingHandlers(workspace, profiles) {
  return {
    inspectBackup,
    async setupProgress(data) {
      const edits = draft.safeParse(data);
      if (!edits.success) throw Error('无法保存建站进度，请检查资料长度。');
      const state = await workspace.progress('profile', edits.data);
      return { completed: state.completed };
    },
    async siteProfileSave(data) {
      const state = await workspace.inspect();
      if (state.kind === 'interrupted') throw Error('请先核对未完成的迁移。');
      const saved = await profiles.siteProfileSave(data);
      if (!state.completed) await workspace.complete();
      return saved;
    },
  };
}
