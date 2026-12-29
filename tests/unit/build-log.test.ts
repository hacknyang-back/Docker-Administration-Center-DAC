import { describe, it, expect } from 'vitest';
import { parseBuildLog } from '../../packages/lint/buildlog';

const LOG = `#0 building with "default" instance using docker driver

#1 [internal] load build definition from Dockerfile
#1 transferring dockerfile: 312B done
#1 DONE 0.0s

#4 [1/3] FROM docker.io/library/node:22-alpine@sha256:abc
#4 DONE 0.1s

#5 [2/3] WORKDIR /app
#5 CACHED

#6 [3/3] COPY server.js .
#6 DONE 0.2s

#7 [3/3] RUN false
#7 ERROR: process "/bin/sh -c false" did not complete successfully: exit code: 1
`;
describe('parseBuildLog', () => {
  it('the line that names the builder is no step: it never ends, and "running" stood there for good (v0.4.1)', () => {
    const s = parseBuildLog(`#0 building with "default" instance using docker driver\n\n#1 [internal] load build definition from Dockerfile\n#1 DONE 0.0s\n`); expect(s.map((x) => x.n)).toEqual([1]);
  });
  it('extracts steps with cached/done/error', () => {
    const s = parseBuildLog(LOG);
    expect(s.map((x) => x.n)).toEqual([1, 4, 5, 6, 7]);
    expect(s.find((x) => x.n === 5)).toMatchObject({ cached: true, name: '[2/3] WORKDIR /app' });
    expect(s.find((x) => x.n === 6)).toMatchObject({ done: true, sec: 0.2, cached: false });
    expect(s.find((x) => x.n === 7)?.error).toBe(true);
  });
  it('a step whose result is in the left-out middle of a long log is not "running"', () => {
    const cut = '\n[DAC] ⋯ 123,456자 생략 / characters left out ⋯\n';
    const s = parseBuildLog(`#4 [1/4] FROM node\n#4 DONE 0.1s\n#5 [2/4] WORKDIR /app\n#6 [3/4] RUN npm ci\n#6 1.0 a\n${cut}#6 9.0 b\n#7 [4/4] COPY . .\n`);
    expect(s.map((x) => [x.n, x.done, !!x.lost])).toEqual([[4, true, false], [5, false, true], [6, false, false], [7, false, false]]);
    const late = parseBuildLog(`#4 [1/6] FROM node\n#4 DONE 0.1s\n${cut}#9 12.3 compiling\n#9 extracting x 0.1s done\n#9 ERROR: exit code: 1\n#10 [6/6] COPY . .\n#11 exporting to image\n`);
    expect(late.map((x) => [x.n, x.name, x.error])).toEqual([[4, '[1/6] FROM node', false], [9, '', true], [10, '[6/6] COPY . .', false], [11, 'exporting to image', false]]); // no name: its first line is left out
    expect(parseBuildLog(`#6 [3/4] RUN npm ci\n${cut}#6 DONE 9.1s\n`)[0]).toMatchObject({ done: true, sec: 9.1, lost: false });
  });
});
