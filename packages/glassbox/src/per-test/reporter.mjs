// glassbox: a Vitest reporter that reports nothing. Once the repo's config is read it adds
// glassbox's per-test setup file ($GLASSBOX_PER_TEST_SETUP) to every project's setupFiles, after
// the repo's own: a `--setupFiles` flag would replace them instead.
export default class GlassboxPerTestSetup {
  onInit(vitest) {
    const setup = process.env.GLASSBOX_PER_TEST_SETUP;
    if (!setup) return;
    for (const project of vitest.projects) {
      if (!project.config.setupFiles.includes(setup)) project.config.setupFiles.push(setup);
    }
  }
}
