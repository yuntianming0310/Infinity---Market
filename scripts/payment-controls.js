// This module is injected only by the standalone, loopback-only demo server.
const bar = document.createElement('aside')
bar.id = 'payment-demo'
bar.innerHTML = `
<style>
  #payment-demo{display:flex;align-items:center;justify-content:center;gap:16px;background:#fff2c8;color:#513807;font:500 13px system-ui;padding:6px 8px;flex-wrap:wrap}
  #payment-demo select,#payment-demo button{color:inherit;background:#ffffff91;border-radius:16px;padding:6px 10px;cursor:pointer}
  #payment-demo select{color-scheme:light}
  #payment-demo button{text-decoration:underline;text-underline-offset:3px}
  .demo-confirm{border-radius:24px;padding:12px 18px;background:#fff2c8;color:#513807;font-size:14px;font-weight:550;align-self:flex-start}
  @media(max-width:540px){#payment-demo{gap:6px;font-size:12px}#payment-demo select,#payment-demo button{padding:7px 5px}}
</style>
<span>模拟支付 · 不扣款</span>
<select aria-label="下次发起支付的场景">
  <option value="qr">扫码支付</option>
  <option value="redirect">跳转收银台</option>
  <option value="check-error">付款后查单失败</option>
  <option value="pending">支付待核实</option>
  <option value="invalid">二维码异常</option>
</select>
<form method="post" action="/__demo/limit"><button>模拟两笔待核实</button></form>
<form method="post" action="/__demo/reset"><button>重置演示</button></form>`
document.body.prepend(bar)
const select = bar.querySelector('select')
select.disabled = true
select.value = (await (await fetch('/__demo/scenario')).json()).scenario
select.disabled = false
select.onchange = async () => {
  select.disabled = true
  await fetch('/__demo/scenario/' + select.value, { method: 'POST' })
  if (location.pathname === '/order') location.reload()
  select.disabled = false
}

function addPaymentControls() {
  for (const panel of document.querySelectorAll('.inf-ord-qr-body')) {
    if (panel.querySelector('.demo-confirm')) continue
    const id = panel
      .closest('.inf-ord-collapse')
      .id.replace('inf-ord-details-', '')
    const pay = document.createElement('button')
    pay.className = 'demo-confirm'
    pay.textContent = '模拟扫码付款 · 无需真扫'
    pay.onclick = async () => {
      pay.disabled = true
      const response = await fetch('/__demo/paid/' + id, { method: 'POST' })
      if (response.ok) {
        pay.textContent = '模拟付款完成，正在核实…'
        panel.querySelector('.inf-ord-qr-actions button').click()
      } else {
        pay.textContent = '演示已重置，请刷新页面'
      }
    }
    panel.prepend(pay)
  }
}
new MutationObserver(addPaymentControls).observe(
  document.getElementById('root'),
  { subtree: true, childList: true }
)
addPaymentControls()
