require('dotenv').config();

const readline = require('readline');
const bcrypt = require('bcrypt');
const pool = require('../src/config/database');

function ask(question, hidden) {
  if (!hidden || !process.stdin.isTTY) {
    return new Promise((resolve) => {
      const terminal = readline.createInterface({ input: process.stdin, output: process.stdout });
      terminal.question(question, (answer) => {
        terminal.close();
        resolve(answer);
      });
    });
  }

  return new Promise((resolve) => {
    const stdin = process.stdin;
    const stdout = process.stdout;
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    let answer = '';
    const onData = (key) => {
      if (key.toString() === '\u0003') {
        stdin.setRawMode(false);
        process.exit(130);
      }
      if (key.toString() === '\r' || key.toString() === '\n') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        stdout.write('\n');
        resolve(answer);
        return;
      }
      if (key.toString() === '\u007f') {
        answer = answer.slice(0, -1);
      } else {
        answer += key.toString();
      }
    };
    stdin.on('data', onData);
  });
}

async function main() {
  const username = (process.env.ADMIN_USERNAME || await ask('Username: ')).trim();
  const email = (process.env.ADMIN_EMAIL || await ask('Email: ')).trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || await ask('Password (minimum 12 characters): ', true);
  const roleInput = (process.env.ADMIN_ROLE || await ask('Role [admin/teacher] (default admin): ')).trim().toLowerCase();
  const role = roleInput || 'admin';

  if (!username || username.length > 50) throw new Error('Username is required and must be at most 50 characters');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new Error('Enter a valid email address');
  if (password.length < 12) throw new Error('Password must be at least 12 characters');
  if (!['admin', 'teacher'].includes(role)) throw new Error('Role must be admin or teacher');

  const passwordHash = await bcrypt.hash(password, 12);
  await pool.query(
    'INSERT INTO users (username, email, password_hash, role) VALUES ($1, $2, $3, $4)',
    [username, email, passwordHash, role]
  );
  console.log(`${role} account created.`);
}

main()
  .catch((error) => {
    console.error('Unable to create account:', error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
