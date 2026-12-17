import launch from './vitest.launch.config';
// The shared QA fixtures use every module (HR included), as `test:qa` does. The browser
// suite covers Document Studio under a deployment module ceiling.
process.env.OPERIX_MODULE_ALLOWLIST = '';
export default launch;
