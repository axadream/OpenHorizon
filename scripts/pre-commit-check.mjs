// Claude Code PreToolUse hook: runs `npm run check` before `git commit`. Silent on pass.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const input = JSON.parse(readFileSync(0, 'utf8'));
const command = input.tool_input?.command ?? '';
if (!/\bgit\b[^;&|\n]*\bcommit\b/.test(command)) process.exit(0);

const result = spawnSync('npm run check', { shell: true, encoding: 'utf8', cwd: process.env.CLAUDE_PROJECT_DIR });
if (result.status === 0) process.exit(0);

const output = `${result.stdout}\n${result.stderr}`
  .trim()
  .split('\n')
  .filter((line) => !/:\d+:\d+: warning /.test(line))
  .slice(-30)
  .join('\n');
console.error(`npm run check failed, commit blocked:\n${output}`);
process.exit(2);
