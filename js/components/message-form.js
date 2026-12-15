/* Anonymous 100-character message form via Web3Forms.
   Supports in-place language switching without discarding the user's draft. */
import { MSG_CONFIG } from '../data/site-data.js';
import { t } from '../core/i18n.js';
import { setIcon } from '../core/dom.js';

const MAX_MESSAGE_LENGTH = 100;

export function wireMessageForm(root) {
  const box = root.querySelector('#msg-text');
  const count = root.querySelector('#msg-count');
  const button = root.querySelector('#msg-send');
  const label = root.querySelector('.msg-send-label');
  const hint = root.querySelector('#msg-hint');
  const hp = root.querySelector('#msg-hp');
  if (!box || !count || !button || !label || !hint) return { updateLang() {} };

  let hintKey = '';
  let formState = 'idle'; // 'idle' | 'sending' | 'sent' | 'error'

  const HINTS = {
    empty: () => t('请输入留言', 'Enter a message', '메시지를 입력하세요'),
    unavailable: () => t('留言暂时无法发送，请通过邮箱联系。', 'Messages are unavailable. Please use email.', '메시지를 보낼 수 없습니다. 이메일로 연락해 주세요.'),
    sending: () => t('发送中…', 'Sending…', '보내는 중…'),
    sent: () => t('留言已发送', 'Message sent', '메시지를 보냈습니다'),
    failed: () => t('发送失败，请稍后再试', 'Send failed, try again later', '전송 실패, 나중에 다시 시도'),
  };

  function renderButtonLabel() {
    label.textContent = formState === 'sent'
      ? t('已发送', 'Sent', '전송됨')
      : formState === 'error'
        ? t('重试', 'Retry', '재시도')
        : t('发送', 'Send', '보내기');
  }

  function setFeedback(next) {
    formState = next;
    button.dataset.state = next;
    button.classList.remove('is-launching');
    renderButtonLabel();
    setIcon(button.querySelector('.msg-plane'), next === 'sent' ? 'check' : next === 'error' ? 'retry' : 'plane');
  }

  function setHint(key) {
    hintKey = key;
    hint.textContent = key && HINTS[key] ? HINTS[key]() : '';
  }

  function updateCount() {
    count.textContent = `${box.value.length} / ${MAX_MESSAGE_LENGTH}`;
  }

  function launchPlane() {
    setFeedback('idle');
    button.classList.remove('is-launching');
    void button.offsetWidth;
    button.classList.add('is-launching');
    window.setTimeout(() => button.classList.remove('is-launching'), 850);
  }

  box.addEventListener('input', () => {
    updateCount();
    if (!button.disabled && (formState === 'sent' || formState === 'error')) {
      setFeedback('idle');
      setHint('');
    }
    if (box.getAttribute('aria-invalid') === 'true') {
      box.removeAttribute('aria-invalid');
      setHint('');
    }
  });

  button.addEventListener('click', async () => {
    const submittedValue = box.value;
    const text = submittedValue.trim();
    if (!text) {
      setHint('empty');
      box.setAttribute('aria-invalid', 'true');
      box.focus();
      return;
    }
    if (hp?.value) return;

    if (!MSG_CONFIG.web3formsKey) {
      setHint('unavailable');
      setFeedback('error');
      return;
    }

    launchPlane();
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    setHint('sending');
    try {
      const response = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          access_key: MSG_CONFIG.web3formsKey,
          subject: 'eytle.cn 留言',
          message: text,
          from_page: 'eytle.cn',
          botcheck: hp?.value || '',
        }),
      });
      const data = await response.json();
      if (response.ok && data.success) {
        setHint('sent');
        if (box.value === submittedValue) box.value = '';
        updateCount();
        setFeedback(box.value ? 'idle' : 'sent');
      } else {
        throw new Error(data.message || 'failed');
      }
    } catch {
      setHint('failed');
      setFeedback('error');
    } finally {
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
  });

  updateCount();
  return {
    updateLang() {
      box.placeholder = t('输入留言…', 'Enter your message…', '메시지를 입력하세요…');
      renderButtonLabel();
      if (hintKey && HINTS[hintKey]) hint.textContent = HINTS[hintKey]();
    },
  };
}
