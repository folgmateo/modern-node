import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const config = require('./config.json');
const buf = new Buffer('hola');
const copy = JSON.parse(JSON.stringify({ a: 1 }));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// new Buffer('in a comment is ignored')
fs.exists('x', () => {});
const name = 'abcdef'.substr(1, 2);
console.log(__dirname);
