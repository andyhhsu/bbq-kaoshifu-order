/**
 * BBQ 烤師傅 永吉店 門市線上點餐系統 — Google Sheets 雲端同步後端
 *
 * 啟用步驟：
 * 1. 新建一份 Google 試算表
 * 2. 點上方選單「擴充功能」→「Apps Script」
 * 3. 清空預設內容，將本檔案完整貼上並儲存
 * 4. 點右上角「部署」→「新增部署作業」
 *    - 類型：網頁應用程式
 *    - 執行身分：我
 *    - 誰可以存取：所有人
 * 5. 複製產生的 Web App URL（結尾為 /exec），貼入點餐網頁的「雲端同步」設定中即可！
 */

const SHEET_ORDERS = '訂單明細';
const SHEET_META = '團次設定';

function getOrCreateSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  let orderSheet = ss.getSheetByName(SHEET_ORDERS);
  if (!orderSheet) {
    orderSheet = ss.insertSheet(SHEET_ORDERS);
    orderSheet.appendRow(['id', 'staffName', 'itemsJson', 'note', 'payMethod', 'total', 'paid', 'updatedAt']);
  }

  let metaSheet = ss.getSheetByName(SHEET_META);
  if (!metaSheet) {
    metaSheet = ss.insertSheet(SHEET_META);
    metaSheet.appendRow(['key', 'value']);
    metaSheet.appendRow(['roundName', '今日外送團']);
    metaSheet.appendRow(['roundNotice', '']);
    metaSheet.appendRow(['locked', 'false']);
  }

  return { orderSheet, metaSheet };
}

function readMeta(metaSheet) {
  const rows = metaSheet.getDataRange().getValues();
  const meta = { roundName: '今日外送團', roundNotice: '', locked: false };
  for (let i = 1; i < rows.length; i++) {
    const k = String(rows[i][0] || '');
    const v = String(rows[i][1] || '');
    if (k === 'roundName' && v) meta.roundName = v;
    if (k === 'roundNotice') meta.roundNotice = v;
    if (k === 'locked') meta.locked = v === 'true';
  }
  return meta;
}

function writeMeta(metaSheet, patch) {
  const current = readMeta(metaSheet);
  const next = {
    roundName: patch.roundName !== undefined ? String(patch.roundName) : current.roundName,
    roundNotice: patch.roundNotice !== undefined ? String(patch.roundNotice) : current.roundNotice,
    locked: patch.locked !== undefined ? Boolean(patch.locked) : current.locked
  };
  metaSheet.clearContents();
  metaSheet.appendRow(['key', 'value']);
  metaSheet.appendRow(['roundName', next.roundName]);
  metaSheet.appendRow(['roundNotice', next.roundNotice]);
  metaSheet.appendRow(['locked', next.locked ? 'true' : 'false']);
  return next;
}

function readOrders(orderSheet) {
  const rows = orderSheet.getDataRange().getValues();
  const list = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r[0]) continue;
    let items = [];
    try {
      items = JSON.parse(r[2] || '[]');
    } catch (e) {
      items = [];
    }
    list.push({
      id: String(r[0]),
      staffName: String(r[1] || ''),
      items: items,
      note: String(r[3] || ''),
      payMethod: String(r[4] || '現金'),
      total: Number(r[5] || 0),
      paid: r[6] === true || String(r[6]).toLowerCase() === 'true',
      updatedAt: String(r[7] || '')
    });
  }
  return list;
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  const { orderSheet, metaSheet } = getOrCreateSheets();
  const meta = readMeta(metaSheet);
  const orders = readOrders(orderSheet);
  return jsonOut({
    ok: true,
    roundName: meta.roundName,
    roundNotice: meta.roundNotice,
    locked: meta.locked,
    orders: orders
  });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    const action = body.action;
    const { orderSheet, metaSheet } = getOrCreateSheets();
    let meta = readMeta(metaSheet);

    if (action === 'submitOrder') {
      if (meta.locked) {
        return jsonOut({ ok: false, error: '本團已截單鎖定' });
      }
      const order = body.order;
      const rows = orderSheet.getDataRange().getValues();
      let foundRow = -1;
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]) === String(order.id) || String(rows[i][1]) === String(order.staffName)) {
          foundRow = i + 1;
          break;
        }
      }
      const rowValues = [
        order.id,
        order.staffName,
        JSON.stringify(order.items || []),
        order.note || '',
        order.payMethod || '現金',
        Number(order.total || 0),
        Boolean(order.paid),
        order.updatedAt || new Date().toISOString()
      ];
      if (foundRow > 0) {
        orderSheet.getRange(foundRow, 1, 1, 8).setValues([rowValues]);
      } else {
        orderSheet.appendRow(rowValues);
      }
    } else if (action === 'updatePayment') {
      const rows = orderSheet.getDataRange().getValues();
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]) === String(body.id)) {
          if (body.payMethod !== undefined) {
            orderSheet.getRange(i + 1, 5).setValue(String(body.payMethod));
          }
          if (body.paid !== undefined) {
            orderSheet.getRange(i + 1, 7).setValue(Boolean(body.paid));
          }
          break;
        }
      }
    } else if (action === 'deleteOrder') {
      const rows = orderSheet.getDataRange().getValues();
      for (let i = rows.length - 1; i >= 1; i--) {
        if (String(rows[i][0]) === String(body.id)) {
          orderSheet.deleteRow(i + 1);
          break;
        }
      }
    } else if (action === 'clearOrders') {
      if (orderSheet.getLastRow() > 1) {
        orderSheet.deleteRows(2, orderSheet.getLastRow() - 1);
      }
    } else if (action === 'updateMeta') {
      meta = writeMeta(metaSheet, body);
    } else if (action === 'newRound') {
      if (orderSheet.getLastRow() > 1) {
        orderSheet.deleteRows(2, orderSheet.getLastRow() - 1);
      }
      meta = writeMeta(metaSheet, {
        roundName: body.roundName || '今日外送團',
        roundNotice: body.roundNotice !== undefined ? body.roundNotice : meta.roundNotice,
        locked: false
      });
    }

    return jsonOut({
      ok: true,
      roundName: meta.roundName,
      roundNotice: meta.roundNotice,
      locked: meta.locked,
      orders: readOrders(orderSheet)
    });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}
