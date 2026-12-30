// #ifdef H5
export function printOrder(order, items) {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (v) => Number(v || 0).toFixed(2);
  const statusText = order.status === 'completed' ? '已完成' : order.status === 'cancelled' ? '已取消' : '已确认';
  const rows = (items || []).map((it) => `
    <tr>
      <td>${esc(it.product_name)}</td>
      <td style="text-align:right">${fmt(it.unit_price)}</td>
      <td style="text-align:right">${esc(it.quantity)}</td>
      <td style="text-align:right">${fmt(it.subtotal)}</td>
    </tr>`).join('');
  const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>订单 ${esc(order.order_no)}</title>
  <style>
    body{font-family:-apple-system,BlinkMacSystemFont,'Microsoft YaHei',sans-serif;color:#1f2329;padding:24px;max-width:680px;margin:0 auto}
    h1{font-size:20px;margin:0 0 14px} .meta{font-size:12px;color:#666;line-height:1.9;border-bottom:1px solid #ddd;padding-bottom:12px}
    table{width:100%;border-collapse:collapse;margin-top:16px;font-size:13px}
    th,td{padding:8px 6px;border-bottom:1px solid #eee;text-align:left}
    th{background:#f5f6f8} .sum{margin-top:16px;font-size:13px;line-height:2;text-align:right}
    .total{font-size:18px;font-weight:700;color:#1677ff} .foot{margin-top:24px;font-size:11px;color:#999;text-align:center}
    @media print{body{padding:0}.no-print{display:none}}
  </style></head><body>
  <h1>订单确认单</h1>
  <div class="meta">
    订单号：${esc(order.order_no)}<br>
    状态：${statusText}　客户：${esc(order.customer_name || '—')}<br>
    下单人：${esc(order.creator_name || '—')}　下单时间：${esc(String(order.created_at || '').replace('T', ' ').slice(0, 19))}<br>
    备注：${esc(order.remark || '—')}
  </div>
  <table><thead><tr><th>商品</th><th style="text-align:right">单价</th><th style="text-align:right">数量</th><th style="text-align:right">小计</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="sum">
    <div>商品原价：¥${fmt(order.original_amount)}</div>
    <div>使用积分：${Number(order.points_used || 0)}（抵扣 ¥${fmt(order.points_discount)}）</div>
    <div class="total">实付金额：¥${fmt(order.total_amount)}</div>
    <div>完成后获得积分：${Number(order.points_reward || 0)}</div>
  </div>
  <div class="foot">打印时间：${new Date().toLocaleString('zh-CN')}</div>
  <div class="no-print" style="text-align:center;margin-top:20px"><button onclick="window.print()" style="padding:8px 24px;font-size:14px">打印</button></div>
  </body></html>`;
  const frame = document.createElement('iframe');
  frame.style.position = 'fixed';
  frame.style.right = '0';
  frame.style.bottom = '0';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  document.body.appendChild(frame);
  const doc = frame.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();
  frame.contentWindow.focus();
  setTimeout(() => { try { frame.contentWindow.print(); } catch {} }, 250);
  setTimeout(() => { try { document.body.removeChild(frame); } catch {} }, 60000);
}
// #endif

// #ifndef H5
export function printOrder() {
  uni.showToast({ title: '请在浏览器端打印订单', icon: 'none' });
}
// #endif
