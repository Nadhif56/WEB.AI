const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

class MockSheet {
  constructor(name) {
    this.name = name;
    this.rows = [];
  }

  getLastRow() {
    return this.rows.length;
  }

  getDataRange() {
    return this.getRange(1, 1, Math.max(this.rows.length, 1), Math.max(this.rows[0]?.length || 1, 1));
  }

  getRange(row, column, rowCount, columnCount) {
    return {
      getValues: () => Array.from({ length: rowCount }, (_, rowOffset) =>
        Array.from({ length: columnCount }, (_, columnOffset) =>
          this.rows[row - 1 + rowOffset]?.[column - 1 + columnOffset] ?? '')
      ),
      setValues: (values) => values.forEach((valuesRow, rowOffset) => {
        const targetRow = row - 1 + rowOffset;
        if (!this.rows[targetRow]) this.rows[targetRow] = [];
        valuesRow.forEach((value, columnOffset) => {
          this.rows[targetRow][column - 1 + columnOffset] = value;
        });
      })
    };
  }

  appendRow(row) {
    this.rows.push([...row]);
  }

  deleteRow(row) {
    this.rows.splice(row - 1, 1);
  }

  setFrozenRows() {}
}

function createAppsScriptContext() {
  const sheets = new Map();
  let uuid = 0;
  const spreadsheet = {
    getSheetByName: (name) => sheets.get(name) || null,
    insertSheet: (name) => {
      const sheet = new MockSheet(name);
      sheets.set(name, sheet);
      return sheet;
    }
  };
  const context = vm.createContext({
    SpreadsheetApp: { openById: () => spreadsheet },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (name) => ({ SPREADSHEET_ID: 'test-sheet', APPS_SCRIPT_SECRET: 'test-secret' })[name] || ''
      })
    },
    LockService: {
      getScriptLock: () => ({ waitLock() {}, releaseLock() {} })
    },
    Utilities: {
      getUuid: () => `00000000-0000-4000-8000-${String(++uuid).padStart(12, '0')}`
    }
  });
  const projectRoot = path.join(__dirname, '..');
  for (const file of ['code.gs', 'setup.gs']) {
    vm.runInContext(fs.readFileSync(path.join(projectRoot, file), 'utf8'), context, { filename: file });
  }
  return context;
}

test('seeded redeem codes are single-use and active subscriptions extend by 30 days', () => {
  const app = createAppsScriptContext();
  app.initTables();
  const codes = app.records_('RedeemCodes');
  assert.equal(codes.length, 30);

  const role = app.records_('Roles').find((item) => item.name === 'user');
  const firstUser = app.createUser_({ name: 'Test One', email: 'one@example.test', role_id: role.id });
  const secondUser = app.createUser_({ name: 'Test Two', email: 'two@example.test', role_id: role.id });

  const basic = codes.find((item) => item.plan === 'basic');
  const pro = codes.find((item) => item.plan === 'pro');
  const firstClaim = app.redeemSubscription_(firstUser.id, basic.code);
  const thirtyDays = 30 * 24 * 60 * 60 * 1000;
  assert.equal(new Date(firstClaim.expires_at).getTime() - new Date(firstClaim.starts_at).getTime(), thirtyDays);
  assert.throws(() => app.redeemSubscription_(secondUser.id, basic.code), (error) => error.code === 'redeem_code_used');

  const secondClaim = app.redeemSubscription_(firstUser.id, pro.code);
  assert.equal(new Date(secondClaim.expires_at).getTime() - new Date(firstClaim.expires_at).getTime(), thirtyDays);
  assert.equal(app.currentSubscription_(firstUser.id).plan, 'pro');
});
