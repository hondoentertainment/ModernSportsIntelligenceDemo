import { listPublicSmokePaths } from '../lib/reach/publicCards.ts';

process.stdout.write(`${JSON.stringify(listPublicSmokePaths())}\n`);
