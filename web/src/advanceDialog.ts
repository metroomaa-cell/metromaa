export type AdvancePaymentMethod = {
  id: string;
  label: string;
  labelBn: string;
  number: string;
  accountType: string;
  color: string;
};

export type AdvanceChallengeData = {
  orderId: string;
  total: number;
  advanceAmount: number;
  codDue: number;
  tier: string;
  customerPhone: string;
  paymentMethods: AdvancePaymentMethod[];
  noteBn?: string;
  noteEn?: string;
};

export type AdvanceSubmitResult = {
  id: string;
  total: number;
  status: string;
  codDue: number;
  advanceAmount: number;
  advanceStatus: string;
  verified: boolean;
};

function fmtTaka(n: number): string {
  return 'Tk ' + (Number(n) || 0).toLocaleString('en-US');
}

function detectBn(): boolean {
  try {
    const saved = localStorage.getItem('dot_store_lang') || localStorage.getItem('store_lang') || '';
    if (saved === 'en') return false;
    if (saved === 'bn') return true;
    if (document.documentElement.lang === 'bn') return true;
    // Landing pages are predominantly Bengali
    if (/^\/(page|l)\//.test(window.location.pathname)) return true;
  } catch {}
  return true;
}

export function openAdvancePaymentDialog(data: AdvanceChallengeData): Promise<AdvanceSubmitResult> {
  return new Promise((resolve, reject) => {
    const isBn = detectBn();
    const methods = Array.isArray(data.paymentMethods) && data.paymentMethods.length > 0
      ? data.paymentMethods
      : [];
    let selectedMethod = methods[0] || { id: 'bkash', label: 'bKash', labelBn: 'বিকাশ', number: '', accountType: 'Personal', color: '#E2136E' };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const backdrop = document.createElement('div');
    backdrop.className = 'adv-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', isBn ? 'অগ্রিম পেমেন্ট কনফার্মেশন' : 'Advance Payment Confirmation');

    const sheet = document.createElement('div');
    sheet.className = 'adv-sheet';
    sheet.onclick = (e) => e.stopPropagation();

    const handle = document.createElement('div');
    handle.className = 'adv-handle';

    const head = document.createElement('div');
    head.className = 'adv-head';
    const titleWrap = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'adv-title';
    title.textContent = isBn
      ? (data.tier === 'high' ? '🛡️ অর্ডার নিশ্চিত করতে আংশিক অগ্রিম' : '🛡️ অর্ডার নিশ্চিত করতে অগ্রিম ডেলিভারি চার্জ')
      : (data.tier === 'high' ? '🛡️ Partial Advance to Confirm Order' : '🛡️ Delivery Charge Advance Required');
    const sub = document.createElement('div');
    sub.className = 'adv-sub';
    sub.textContent = isBn
      ? (data.noteBn || 'আপনার অর্ডারটি নিশ্চিত করতে শুধুমাত্র অগ্রিম টাকা নিচের নম্বরে পাঠিয়ে TrxID দিন। বাকি টাকা পণ্য হাতে পেয়ে কুরিয়ারকে দিবেন।')
      : (data.noteEn || 'Please send the advance amount below and enter the TrxID. Pay the remaining balance Cash on Delivery.');
    titleWrap.append(title, sub);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'adv-close';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.textContent = '×';
    head.append(titleWrap, closeBtn);

    // 3-Column Clear Math Summary
    const summary = document.createElement('div');
    summary.className = 'adv-summary';
    const mkCol = (lbl: string, val: string, extraCls = '') => {
      const col = document.createElement('div');
      col.className = 'adv-sum-col ' + extraCls;
      const l = document.createElement('span');
      l.textContent = lbl;
      const v = document.createElement('strong');
      v.textContent = val;
      col.append(l, v);
      return col;
    };
    summary.append(
      mkCol(isBn ? 'মোট বিল' : 'Order Total', fmtTaka(data.total)),
      mkCol(isBn ? 'এখন অগ্রিম' : 'Pay Now', fmtTaka(data.advanceAmount), 'adv-sum-now'),
      mkCol(isBn ? 'হাতে পেয়ে (COD)' : 'Pay on Delivery', fmtTaka(data.codDue), 'adv-sum-cod')
    );

    // Payment Method Tabs
    const tabsWrap = document.createElement('div');
    tabsWrap.className = 'adv-tabs';

    // Number Display Card
    const numCard = document.createElement('div');
    numCard.className = 'adv-num-card';
    const numLeft = document.createElement('div');
    const numMeta = document.createElement('div');
    numMeta.className = 'adv-num-meta';
    const numVal = document.createElement('div');
    numVal.className = 'adv-num-val';
    numLeft.append(numMeta, numVal);

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'adv-copy-btn';
    copyBtn.textContent = isBn ? '📋 কপি করুন' : '📋 Copy';
    numCard.append(numLeft, copyBtn);

    const renderSelectedMethod = () => {
      const m = selectedMethod;
      const actionText = m.accountType === 'Merchant'
        ? (isBn ? 'Payment করুন' : 'Make Payment')
        : (isBn ? 'Send Money করুন' : 'Send Money');
      numMeta.textContent = `${isBn ? m.labelBn : m.label} (${m.accountType}) · ${actionText}`;
      numVal.textContent = m.number || '—';
      copyBtn.textContent = isBn ? '📋 কপি করুন' : '📋 Copy';
      copyBtn.classList.remove('copied');
      Array.from(tabsWrap.children).forEach((el, idx) => {
        const btn = el as HTMLButtonElement;
        const active = methods[idx]?.id === m.id;
        btn.classList.toggle('on', active);
      });
    };

    methods.forEach((m) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'adv-tab-btn';
      const dot = document.createElement('span');
      dot.className = 'adv-tab-dot';
      dot.style.background = m.color || '#b48e4c';
      const txt = document.createElement('span');
      txt.textContent = isBn ? m.labelBn : m.label;
      btn.append(dot, txt);
      btn.onclick = () => {
        selectedMethod = m;
        renderSelectedMethod();
      };
      tabsWrap.append(btn);
    });
    renderSelectedMethod();

    copyBtn.onclick = async () => {
      const num = selectedMethod.number;
      if (!num) return;
      try {
        await navigator.clipboard.writeText(num);
      } catch {
        const ta = document.createElement('textarea');
        ta.value = num;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      copyBtn.textContent = isBn ? '✓ কপি হয়েছে' : '✓ Copied';
      copyBtn.classList.add('copied');
      setTimeout(() => {
        copyBtn.textContent = isBn ? '📋 কপি করুন' : '📋 Copy';
        copyBtn.classList.remove('copied');
      }, 2200);
    };

    // Error / Success Banner
    const statusBox = document.createElement('div');
    statusBox.className = 'adv-status';
    statusBox.style.display = 'none';

    // Form
    const form = document.createElement('form');
    form.className = 'adv-form';

    const f1 = document.createElement('div');
    f1.className = 'adv-field';
    const l1 = document.createElement('label');
    l1.textContent = isBn ? 'Transaction ID (TrxID) *' : 'Transaction ID (TrxID) *';
    const trxInput = document.createElement('input');
    trxInput.type = 'text';
    trxInput.required = true;
    trxInput.placeholder = isBn ? 'যেমন: BHC9X2K1L8' : 'e.g. BHC9X2K1L8';
    trxInput.autocomplete = 'off';
    trxInput.oninput = () => {
      trxInput.value = trxInput.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
    };
    f1.append(l1, trxInput);

    const f2 = document.createElement('div');
    f2.className = 'adv-field';
    const l2 = document.createElement('label');
    l2.textContent = isBn ? 'যে নম্বর থেকে টাকা পাঠিয়েছেন *' : 'Sender Mobile Number *';
    const senderInput = document.createElement('input');
    senderInput.type = 'tel';
    senderInput.inputMode = 'tel';
    senderInput.required = true;
    senderInput.value = data.customerPhone || '';
    senderInput.placeholder = '01XXXXXXXXX';
    f2.append(l2, senderInput);

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'adv-submit';
    submitBtn.textContent = isBn
      ? `✓ পেমেন্ট কনফার্ম করুন · ${fmtTaka(data.advanceAmount)}`
      : `✓ Confirm Advance · ${fmtTaka(data.advanceAmount)}`;

    const footNote = document.createElement('div');
    footNote.className = 'adv-foot-note';
    footNote.textContent = isBn
      ? `অর্ডার #${data.orderId.replace('DOT-', '')} সংরক্ষিত আছে · টাকা পাঠিয়ে TrxID দিলেই অটো ভেরিফাই হবে`
      : `Order #${data.orderId.replace('DOT-', '')} reserved · Auto-verifies instantly once TrxID matches`;

    form.append(f1, f2, submitBtn);
    sheet.append(handle, head, summary, ...(methods.length > 1 ? [tabsWrap] : []), numCard, statusBox, form, footNote);
    backdrop.append(sheet);
    document.body.append(backdrop);

    const cleanup = () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
      backdrop.remove();
    };

    const cancelWithNotice = () => {
      cleanup();
      reject(new Error(isBn
        ? 'অর্ডারটি হোল্ড রাখা হয়েছে। অগ্রিম পেমেন্ট সম্পন্ন করে TrxID দিলেই অর্ডার কনফার্ম হবে।'
        : 'Your order is on hold until the advance payment is submitted.'));
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelWithNotice();
    };
    window.addEventListener('keydown', onKey);
    closeBtn.onclick = cancelWithNotice;
    backdrop.onclick = (e) => { if (e.target === backdrop) cancelWithNotice(); };

    form.onsubmit = async (e) => {
      e.preventDefault();
      const trx = trxInput.value.trim();
      const sender = senderInput.value.replace(/\D/g, '').slice(-11);
      if (trx.length < 5) {
        statusBox.style.display = 'block';
        statusBox.className = 'adv-status err';
        statusBox.textContent = isBn ? '⚠️ অনুগ্রহ করে সঠিক TrxID লিখুন (কমপক্ষে ৫ অক্ষর)।' : '⚠️ Please enter a valid Transaction ID.';
        trxInput.focus();
        return;
      }

      statusBox.style.display = 'none';
      submitBtn.disabled = true;
      submitBtn.textContent = isBn ? 'ভেরিফাই করা হচ্ছে…' : 'Verifying payment…';

      try {
        const res = await fetch(`/api/orders/${encodeURIComponent(data.orderId)}/submit-advance`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            method: selectedMethod.id,
            trxId: trx,
            senderPhone: sender,
            phone: data.customerPhone,
          }),
        });
        const out = await res.json();
        if (!res.ok) throw new Error(out.error || (isBn ? 'TrxID সাবমিট করা যায়নি।' : 'Could not verify TrxID.'));

        statusBox.style.display = 'block';
        statusBox.className = 'adv-status ok';
        statusBox.textContent = out.verified
          ? (isBn ? '✅ পেমেন্ট অটো-ভেরিফাইড হয়েছে! অর্ডার কনফার্ম হচ্ছে…' : '✅ Payment auto-verified! Confirming order…')
          : (isBn ? '✅ পেমেন্ট তথ্য গৃহীত হয়েছে! অর্ডার কনফার্ম হচ্ছে…' : '✅ Payment submitted! Confirming order…');

        setTimeout(() => {
          cleanup();
          resolve(out as AdvanceSubmitResult);
        }, 650);
      } catch (err: any) {
        statusBox.style.display = 'block';
        statusBox.className = 'adv-status err';
        statusBox.textContent = '⚠️ ' + (err?.message || (isBn ? 'আবার চেষ্টা করুন।' : 'Please try again.'));
        submitBtn.disabled = false;
        submitBtn.textContent = isBn
          ? `✓ পেমেন্ট কনফার্ম করুন · ${fmtTaka(data.advanceAmount)}`
          : `✓ Confirm Advance · ${fmtTaka(data.advanceAmount)}`;
      }
    };

    setTimeout(() => trxInput.focus(), 120);
  });
}
