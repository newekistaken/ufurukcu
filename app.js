(function () {
  'use strict';

  const LETTER = ['A', 'B', 'C', 'D', 'E'];

  // Icons used in Feedback
  const ICONS = {
    check: '<svg class="feedback-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>',
    x: '<svg class="feedback-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>'
  };

  /** Fisher-Yates shuffle */
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Parses years formatted data
  function parseYearsPipe(text) {
    if (!text) return [];
    return text
      .trim()
      .split('\n')
      .filter((line) => line.trim().length > 0)
      .map((line) => {
        const p = line.split('|');
        return [p[0], p[1], parseInt(p[2], 10), p[3].split(',').map(Number)];
      });
  }

  function parseYears2(raw) {
    if (!raw) return [];
    const out = [];
    for (const line of raw.trim().split('\n')) {
      const t = line.trim();
      if (!t) continue;
      const p = t.split('|');
      if (p.length < 6) continue;
      const topic = p[0];
      const ev = p[1];
      const y = parseInt(p[2], 10);
      const nums = p.slice(3).map((x) => parseInt(x, 10));
      out.push([topic, ev, y, nums]);
    }
    return out;
  }

  function yearQ(topic, event, y, pool, exp) {
    let w = pool.filter((x) => x !== y);
    while (w.length < 4) {
      w.push((w[w.length - 1] || y) + 1);
    }
    w = shuffle(w.slice());
    const wrong = w.slice(0, 4).map(String);
    return {
      topic,
      text: `${event} hangi yılda gerçekleşmiştir?`,
      correct: String(y),
      wrong,
      explanation: exp,
    };
  }

  function buildRawQuestionBank() {
    const items = [];
    if (window.YEARS1_PIPE) {
      for (const row of parseYearsPipe(window.YEARS1_PIPE)) {
        const [topic, ev, y, pool] = row;
        items.push(yearQ(topic, ev, y, pool, `${ev} için tarih bilgisi müfredat ve kaynaklara göre ${y} olarak verilir.`));
      }
    }
    if (window.EXTRA_PIPE) {
      for (const row of parseYearsPipe(window.EXTRA_PIPE)) {
        const [topic, ev, y, pool] = row;
        items.push(yearQ(topic, ev, y, pool, `${ev} olayı ${y} yılında gerçekleşmiştir.`));
      }
    }
    if (window.YEARS2_RAW) {
      for (const row of parseYears2(window.YEARS2_RAW)) {
        const [topic, ev, y, pool] = row;
        items.push(yearQ(topic, ev, y, pool, `${ev} olayı genel tarih bilgisine göre ${y} yılıyla ilişkilendirilir.`));
      }
    }
    if (window.FACTS_ARR) {
      for (const o of window.FACTS_ARR) {
        items.push({ topic: o.topic, text: o.text, correct: o.correct, wrong: o.wrong.slice(), explanation: o.explanation });
      }
    }
    if (window.MORE_FACTS_ARR) {
      for (const o of window.MORE_FACTS_ARR) {
        items.push({ topic: o.topic, text: o.text, correct: o.correct, wrong: o.wrong.slice(), explanation: o.explanation });
      }
    }
    
    return items;
  }

  function verifyBank(raw) {
    const errors = [];
    if (!Array.isArray(raw) || raw.length === 0) {
      errors.push('Soru listesi boş veya veri dosyaları tam yüklenmemiş.');
      return errors;
    }
    raw.forEach((q, i) => {
      const p = i + 1;
      if (!q.text) errors.push(`Soru ${p}: metin eksik.`);
      if (!q.correct) errors.push(`Soru ${p}: doğru cevap eksik.`);
      if (!Array.isArray(q.wrong) || q.wrong.length !== 4) errors.push(`Soru ${p}: tam 4 yanlış şık gerekli.`);
    });
    return errors;
  }

  function buildQuizItems(raw) {
    const n = raw.length;
    // Balance correct answer distribution
    const perLetter = Math.floor(n / 5);
    const positions = [];
    for (let L = 0; L < 5; L++) for (let k = 0; k < perLetter; k++) positions.push(L);
    while (positions.length < n) positions.push(Math.floor(Math.random() * 5)); // Remaining slots if not exact multiple of 5
    
    shuffle(positions);

    return raw.map((q, idx) => {
      const correctIndex = positions[idx];
      const wrongShuffled = shuffle(q.wrong.slice());
      const labels = [0, 1, 2, 3, 4];
      const wrongIndices = labels.filter((li) => li !== correctIndex);
      const options = Array(5);
      options[correctIndex] = q.correct;
      wrongIndices.forEach((slot, wi) => {
        options[slot] = wrongShuffled[wi];
      });
      return {
        topic: q.topic || 'Genel Tarih',
        text: q.text,
        options,
        correctIndex,
        explanation: q.explanation,
      };
    });
  }

  // --- UI Controller ---
  
  let quizItems = [];
  let order = [];
  let currentPos = 0;
  let answered = false;
  let score = 0;

  const elProgress = document.getElementById('progress');
  const elTopic = document.getElementById('topic-chip');
  const elQuestion = document.getElementById('question-text');
  const elChoices = document.getElementById('choices');
  const elFeedback = document.getElementById('feedback');
  const elNext = document.getElementById('btn-next');
  const elRestart = document.getElementById('btn-restart');
  const elVerify = document.getElementById('verify-panel');
  const elTotalQ = document.getElementById('total-questions');

  function escapeHtml(s) {
    const d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  }

  function showQuestion() {
    answered = false;
    elFeedback.hidden = true;
    elFeedback.innerHTML = '';
    elNext.hidden = true;

    const qi = order[currentPos];
    const item = quizItems[qi];
    const total = order.length;

    elProgress.textContent = `Soru: ${currentPos + 1} / ${total} | Puan: ${score}`;
    elTopic.textContent = item.topic;
    elQuestion.textContent = item.text;

    elChoices.innerHTML = '';
    LETTER.forEach((L, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'choice';
      b.dataset.index = String(i);
      b.innerHTML = `<div class="choice-letter">${L}</div><div class="choice-text">${escapeHtml(item.options[i])}</div>`;
      b.addEventListener('click', () => onChoose(i, b));
      elChoices.appendChild(b);
    });
  }

  function onChoose(index, btn) {
    if (answered) return;
    answered = true;
    
    const qi = order[currentPos];
    const item = quizItems[qi];
    const correct = item.correctIndex;
    const buttons = elChoices.querySelectorAll('.choice');
    
    // Disable all options
    buttons.forEach((b) => {
      b.disabled = true;
      const bi = Number(b.dataset.index);
      if (bi === correct) b.classList.add('correct');
      else if (bi === index && bi !== correct) b.classList.add('wrong');
    });

    elFeedback.hidden = false;
    
    if (index === correct) {
      score++;
      elProgress.textContent = `Soru: ${currentPos + 1} / ${order.length} | Puan: ${score}`;
      elFeedback.className = 'feedback-panel correct';
      elFeedback.innerHTML = `
        <div class="feedback-title">${ICONS.check} Harika! Doğru Cevap.</div>
        <div class="feedback-exp">${escapeHtml(item.explanation || 'Tebrikler.')}</div>
      `;
    } else {
      const rightLetter = LETTER[correct];
      const rightText = item.options[correct];
      elFeedback.className = 'feedback-panel wrong';
      elFeedback.innerHTML = `
        <div class="feedback-title">${ICONS.x} Maalesef Yanlış.</div>
        <div class="feedback-exp">${escapeHtml(item.explanation || '')}</div>
        <div class="feedback-right-ans">
          <strong>Doğru Cevap:</strong> ${rightLetter}) ${escapeHtml(rightText)}
        </div>
      `;
    }
    
    elNext.hidden = false;
  }

  function nextQuestion() {
    currentPos++;
    if (currentPos >= order.length) {
      finish();
      return;
    }
    showQuestion();
  }

  function finish() {
    elTopic.textContent = 'Sonuç';
    elQuestion.textContent = `Test tamamlandı!`;
    elChoices.innerHTML = '';
    elFeedback.hidden = false;
    elFeedback.className = score === order.length ? 'feedback-panel correct' : 'feedback-panel';
    elFeedback.innerHTML = `
      <div class="feedback-title">${score === order.length ? ICONS.check : ''} Skorunuz: ${score} / ${order.length}</div>
      <div class="feedback-exp">Başarı yüzdesi: %${Math.round((score / order.length) * 100)}</div>
    `;
    elNext.hidden = true;
    elRestart.hidden = false;
  }

  function restart() {
    order = shuffle(quizItems.map((_, i) => i));
    currentPos = 0;
    score = 0;
    elRestart.hidden = true;
    showQuestion();
  }

  function init() {
    try {
      const raw = buildRawQuestionBank();
      const verr = verifyBank(raw);
      
      if (verr.length) {
        elVerify.hidden = false;
        elVerify.innerHTML = '<strong>Hata:</strong><br>' + verr.slice(0,3).join('<br>') + (verr.length > 3 ? '<br>...ve daha fazlası.' : '');
        return;
      }
      
      quizItems = buildQuizItems(raw);
      elTotalQ.textContent = quizItems.length;
      
      elRestart.addEventListener('click', restart);
      elNext.addEventListener('click', nextQuestion);
      restart();
      
    } catch(e) {
      elVerify.hidden = false;
      elVerify.textContent = 'Uygulama başlatılamadı: ' + e.message;
      console.error(e);
    }
  }

  // Allow DOM to load and window scripts to be available
  window.addEventListener('DOMContentLoaded', () => {
    // Some small delay to ensure script loading in case of direct file:// access without localhost
    setTimeout(init, 100);
  });

})();
