const STORAGE_KEY = 'jeopardy-board-state-v1';
const CHANNEL_NAME = 'jeopardy-board-channel';
const DEFAULT_VALUES = [100, 200, 300, 400];

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;

const appRoot = document.querySelector('.app');
const isHost = appRoot?.dataset.host === 'true';

const elements = {
  boardContainer: document.getElementById('board'),
  hostBoard: document.getElementById('host-board'),
  gameTitle: document.getElementById('game-title'),
  hostTitle: document.getElementById('host-title'),
  gameLogo: document.getElementById('game-logo'),
  hostLogo: document.getElementById('host-logo'),
  openHostButton: document.getElementById('open-host'),
  openBoardButton: document.getElementById('open-board'),
  resetBoardButton: document.getElementById('reset-board'),
  themeAudio: document.getElementById('theme-audio'),
  resultVideo: document.getElementById('result-video'),
  resultBanner: document.getElementById('result-banner'),
  overlay: document.getElementById('question-overlay'),
  overlayCategory: document.getElementById('overlay-category'),
  overlayValue: document.getElementById('overlay-value'),
  overlayQuestion: document.getElementById('overlay-question'),
  overlayAnswer: document.getElementById('overlay-answer'),
  overlayBonus: document.getElementById('overlay-bonus'),
  hostQuestionPanel: document.getElementById('host-question-panel'),
  hostQuestionText: document.getElementById('host-question-text'),
  hostQuestionAnswer: document.getElementById('host-question-answer'),
  hostQuestionTitle: document.getElementById('host-question-title'),
  hostQuestionValue: document.getElementById('host-question-value'),
  hostBonusFlag: document.getElementById('host-bonus-flag'),
  revealAnswerButton: document.getElementById('reveal-answer'),
  markCorrectButton: document.getElementById('mark-correct'),
  markWrongButton: document.getElementById('mark-wrong'),
  closeQuestionButton: document.getElementById('close-question'),
  hostEditor: document.getElementById('host-editor'),
  hostAudioPreview: document.getElementById('host-audio-preview'),
  hostVideoPreview: document.getElementById('host-video-preview'),
  hostAudioLabel: document.getElementById('host-audio-label'),
  hostVideoLabel: document.getElementById('host-video-label'),
};

const editorRefs = {
  titleInput: null,
  logoInfo: null,
  themeInfo: null,
  correctInfo: null,
  wrongInfo: null,
  categoryNameInputs: [],
  questionFields: [],
};

let boardState = normalizeBoard(loadBoardState());
let activeQuestion = null;
let answerRevealed = false;
let suppressHostUpdate = false;

initialize();

function initialize() {
  updateIdentityDisplays();
  syncMediaElements();
  if (isHost) {
    buildHostEditor();
    renderHostBoard();
    attachHostEvents();
  } else {
    renderPlayerBoard();
    attachPlayerEvents();
  }
  attachChannel();
}

function attachChannel() {
  if (!channel) {
    return;
  }
  channel.addEventListener('message', (event) => {
    const { type } = event.data || {};
    if (!type) return;

    switch (type) {
      case 'boardUpdate':
        if (isHost && suppressHostUpdate) {
          suppressHostUpdate = false;
          return;
        }
        boardState = normalizeBoard(event.data.board);
        persistBoardState();
        updateIdentityDisplays();
        syncMediaElements();
        if (isHost) {
          syncHostEditorFields();
          renderHostBoard();
          if (activeQuestion) {
            showHostQuestion(activeQuestion.categoryIndex, activeQuestion.questionIndex, { broadcast: false });
          }
        } else {
          renderPlayerBoard();
          if (activeQuestion) {
            showQuestionOnBoard(activeQuestion.categoryIndex, activeQuestion.questionIndex, { broadcast: false });
          }
        }
        break;
      case 'openQuestion':
        activeQuestion = { categoryIndex: event.data.categoryIndex, questionIndex: event.data.questionIndex };
        answerRevealed = false;
        if (isHost) {
          showHostQuestion(activeQuestion.categoryIndex, activeQuestion.questionIndex, { broadcast: false });
        } else {
          showQuestionOnBoard(activeQuestion.categoryIndex, activeQuestion.questionIndex, { broadcast: false });
        }
        break;
      case 'closeQuestion':
        if (isHost) {
          hideHostQuestionPanel();
        } else {
          hideQuestionOverlay();
        }
        activeQuestion = null;
        answerRevealed = false;
        break;
      case 'revealAnswer':
        if (!activeQuestion) return;
        answerRevealed = event.data.reveal;
        if (isHost) {
          updateHostAnswerReveal();
        } else {
          updateOverlayAnswer();
        }
        break;
      case 'playResult':
        if (!isHost) {
          playResultOnBoard(event.data.result);
        }
        break;
      case 'themeControl':
        if (!isHost) {
          controlTheme(event.data.action);
        }
        break;
      case 'requestBoard':
        if (isHost) {
          broadcastBoard();
        }
        break;
      default:
        break;
    }
  });

  if (isHost) {
    broadcastBoard();
  } else {
    channel.postMessage({ type: 'requestBoard' });
  }
}

function loadBoardState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultBoard();
    const parsed = JSON.parse(raw);
    return normalizeBoard(parsed);
  } catch (error) {
    console.warn('Failed to load board state, using defaults', error);
    return createDefaultBoard();
  }
}

function persistBoardState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(boardState));
  } catch (error) {
    console.warn('Unable to persist board state', error);
  }
}

function normalizeBoard(raw) {
  const defaults = createDefaultBoard();
  const result = {
    title: typeof raw?.title === 'string' ? raw.title : defaults.title,
    logo: raw?.logo ?? null,
    themeAudio: raw?.themeAudio ?? null,
    correctVideo: raw?.correctVideo ?? null,
    wrongVideo: raw?.wrongVideo ?? null,
    categories: defaults.categories.map((defaultCategory, categoryIndex) => {
      const sourceCategory = raw?.categories?.[categoryIndex] ?? {};
      return {
        name: typeof sourceCategory.name === 'string' ? sourceCategory.name : defaultCategory.name,
        questions: defaultCategory.questions.map((defaultQuestion, questionIndex) => {
          const sourceQuestion = sourceCategory.questions?.[questionIndex] ?? {};
          const value = Number(sourceQuestion.value);
          return {
            value: Number.isFinite(value) ? value : defaultQuestion.value,
            prompt: typeof sourceQuestion.prompt === 'string' ? sourceQuestion.prompt : '',
            answer: typeof sourceQuestion.answer === 'string' ? sourceQuestion.answer : '',
            bonus: Boolean(sourceQuestion.bonus),
            revealed: Boolean(sourceQuestion.revealed),
          };
        }),
      };
    }),
  };
  return result;
}

function createDefaultBoard() {
  return {
    title: 'Jeopardy!',
    logo: null,
    themeAudio: null,
    correctVideo: null,
    wrongVideo: null,
    categories: Array.from({ length: 6 }, (_, categoryIndex) => ({
      name: `Category ${categoryIndex + 1}`,
      questions: DEFAULT_VALUES.map((value) => ({
        value,
        prompt: '',
        answer: '',
        bonus: false,
        revealed: false,
      })),
    })),
  };
}

function broadcastBoard() {
  if (!channel) return;
  if (isHost) {
    suppressHostUpdate = true;
  }
  channel.postMessage({ type: 'boardUpdate', board: boardState });
}

function updateIdentityDisplays() {
  if (elements.gameTitle) {
    elements.gameTitle.textContent = boardState.title || 'Jeopardy!';
  }
  if (elements.hostTitle) {
    elements.hostTitle.textContent = boardState.title || 'Jeopardy!';
  }
  updateLogo(elements.gameLogo);
  updateLogo(elements.hostLogo);
}

function updateLogo(img) {
  if (!img) return;
  if (boardState.logo?.dataUrl) {
    img.src = boardState.logo.dataUrl;
    img.classList.remove('hidden');
  } else {
    img.src = '';
    img.classList.add('hidden');
  }
}

function syncMediaElements() {
  if (elements.themeAudio) {
    if (boardState.themeAudio?.dataUrl) {
      elements.themeAudio.src = boardState.themeAudio.dataUrl;
    } else {
      elements.themeAudio.removeAttribute('src');
      elements.themeAudio.pause?.();
    }
  }
  if (elements.hostAudioPreview) {
    if (boardState.themeAudio?.dataUrl) {
      elements.hostAudioPreview.src = boardState.themeAudio.dataUrl;
      elements.hostAudioPreview.classList.remove('hidden');
      if (elements.hostAudioLabel) {
        elements.hostAudioLabel.textContent = `Theme audio: ${boardState.themeAudio.name}`;
        elements.hostAudioLabel.classList.remove('hidden');
      }
    } else {
      elements.hostAudioPreview.pause?.();
      elements.hostAudioPreview.classList.add('hidden');
      elements.hostAudioPreview.removeAttribute('src');
      if (elements.hostAudioLabel) {
        elements.hostAudioLabel.textContent = '';
        elements.hostAudioLabel.classList.add('hidden');
      }
    }
  }
  if (elements.hostVideoPreview) {
    elements.hostVideoPreview.pause?.();
    elements.hostVideoPreview.classList.add('hidden');
    elements.hostVideoPreview.removeAttribute('src');
  }
  if (elements.hostVideoLabel) {
    elements.hostVideoLabel.textContent = '';
    elements.hostVideoLabel.classList.add('hidden');
  }
  if (editorRefs.themeInfo) {
    editorRefs.themeInfo.textContent = boardState.themeAudio
      ? `Loaded: ${boardState.themeAudio.name}`
      : 'No audio uploaded yet.';
  }
  if (editorRefs.correctInfo) {
    editorRefs.correctInfo.textContent = boardState.correctVideo
      ? `Loaded: ${boardState.correctVideo.name}`
      : 'No video uploaded yet.';
  }
  if (editorRefs.wrongInfo) {
    editorRefs.wrongInfo.textContent = boardState.wrongVideo
      ? `Loaded: ${boardState.wrongVideo.name}`
      : 'No video uploaded yet.';
  }
  if (editorRefs.logoInfo) {
    editorRefs.logoInfo.textContent = boardState.logo ? `Logo: ${boardState.logo.name}` : 'No logo uploaded.';
  }
}

function attachPlayerEvents() {
  if (elements.openHostButton) {
    elements.openHostButton.addEventListener('click', () => {
      window.open('host.html', 'jeopardy-host');
    });
  }
}

function attachHostEvents() {
  if (elements.openBoardButton) {
    elements.openBoardButton.addEventListener('click', () => {
      window.open('index.html', 'jeopardy-board');
    });
  }
  if (elements.resetBoardButton) {
    elements.resetBoardButton.addEventListener('click', () => {
      resetRevealedQuestions();
    });
  }
  if (elements.revealAnswerButton) {
    elements.revealAnswerButton.addEventListener('click', () => {
      if (!activeQuestion || answerRevealed) return;
      answerRevealed = true;
      updateHostAnswerReveal();
      if (channel) {
        channel.postMessage({ type: 'revealAnswer', reveal: true });
      }
    });
  }
  if (elements.markCorrectButton) {
    elements.markCorrectButton.addEventListener('click', () => {
      markQuestionResult('correct');
    });
  }
  if (elements.markWrongButton) {
    elements.markWrongButton.addEventListener('click', () => {
      markQuestionResult('wrong');
    });
  }
  if (elements.closeQuestionButton) {
    elements.closeQuestionButton.addEventListener('click', () => {
      finalizeQuestion();
    });
  }
}

function renderPlayerBoard() {
  if (!elements.boardContainer) return;
  elements.boardContainer.innerHTML = '';
  boardState.categories.forEach((category) => {
    const column = document.createElement('div');
    column.className = 'board-column';
    const title = document.createElement('div');
    title.className = 'category-title';
    title.textContent = category.name || '';
    column.appendChild(title);
    category.questions.forEach((question) => {
      const tile = document.createElement('button');
      tile.className = 'question-tile';
      tile.type = 'button';
      tile.disabled = true;
      tile.textContent = '';
      if (!question.revealed) {
        tile.textContent = formatValue(question.value);
      } else {
        tile.classList.add('revealed');
      }
      if (question.bonus && !question.revealed) {
        const tag = document.createElement('span');
        tag.className = 'bonus-tag';
        tag.textContent = 'Bonus';
        tile.appendChild(tag);
      }
      column.appendChild(tile);
    });
    elements.boardContainer.appendChild(column);
  });
}

function renderHostBoard() {
  if (!elements.hostBoard) return;
  elements.hostBoard.innerHTML = '';
  boardState.categories.forEach((category, categoryIndex) => {
    const column = document.createElement('div');
    column.className = 'board-column';
    const title = document.createElement('div');
    title.className = 'category-title';
    title.textContent = category.name || '';
    column.appendChild(title);
    category.questions.forEach((question, questionIndex) => {
      const tile = document.createElement('button');
      tile.className = 'question-tile';
      tile.type = 'button';
      tile.textContent = '';
      if (!question.revealed) {
        tile.textContent = formatValue(question.value);
      } else {
        tile.classList.add('revealed');
        tile.disabled = true;
      }
      if (question.bonus && !question.revealed) {
        const tag = document.createElement('span');
        tag.className = 'bonus-tag';
        tag.textContent = 'Bonus';
        tile.appendChild(tag);
      }
      if (!question.revealed) {
        tile.addEventListener('click', () => {
          showHostQuestion(categoryIndex, questionIndex, { broadcast: true });
        });
      }
      column.appendChild(tile);
    });
    elements.hostBoard.appendChild(column);
  });
}

function showHostQuestion(categoryIndex, questionIndex, options = { broadcast: false }) {
  const question = boardState.categories?.[categoryIndex]?.questions?.[questionIndex];
  if (!question) return;
  activeQuestion = { categoryIndex, questionIndex };
  answerRevealed = false;
  if (options.broadcast && channel) {
    channel.postMessage({ type: 'openQuestion', categoryIndex, questionIndex });
  }
  if (elements.hostQuestionPanel) {
    elements.hostQuestionPanel.classList.remove('hidden');
    elements.hostQuestionTitle.textContent = boardState.categories[categoryIndex].name;
    elements.hostQuestionValue.textContent = formatValue(question.value);
    elements.hostQuestionText.textContent = question.prompt || '[Add question prompt]';
    elements.hostQuestionAnswer.textContent = question.answer ? `Answer: ${question.answer}` : 'Answer not set yet.';
    elements.hostQuestionAnswer.classList.remove('revealed');
    elements.hostBonusFlag?.classList.toggle('hidden', !question.bonus);
    updateHostAnswerReveal();
  }
  if (options.broadcast && channel) {
    channel.postMessage({ type: 'revealAnswer', reveal: false });
  }
}

function hideHostQuestionPanel() {
  if (elements.hostQuestionPanel) {
    elements.hostQuestionPanel.classList.add('hidden');
  }
  activeQuestion = null;
  answerRevealed = false;
  if (elements.revealAnswerButton) {
    elements.revealAnswerButton.disabled = false;
  }
}

function showQuestionOnBoard(categoryIndex, questionIndex, options = { broadcast: false }) {
  const question = boardState.categories?.[categoryIndex]?.questions?.[questionIndex];
  if (!question || !elements.overlay) return;
  if (options.broadcast && channel) {
    channel.postMessage({ type: 'openQuestion', categoryIndex, questionIndex });
  }
  elements.overlayCategory.textContent = boardState.categories[categoryIndex].name || '';
  elements.overlayValue.textContent = formatValue(question.value);
  elements.overlayQuestion.textContent = question.prompt || '';
  elements.overlayAnswer.textContent = question.answer ? question.answer : '';
  elements.overlayAnswer.classList.add('hidden');
  elements.overlayBonus.classList.toggle('hidden', !question.bonus);
  elements.resultBanner?.classList.add('hidden');
  if (elements.resultVideo) {
    elements.resultVideo.classList.add('hidden');
    elements.resultVideo.pause?.();
  }
  elements.overlay.classList.remove('hidden');
}

function hideQuestionOverlay() {
  if (!elements.overlay) return;
  elements.overlay.classList.add('hidden');
  elements.overlayAnswer.classList.add('hidden');
}

function updateOverlayAnswer() {
  if (!elements.overlayAnswer) return;
  if (!answerRevealed) {
    elements.overlayAnswer.classList.add('hidden');
  } else {
    elements.overlayAnswer.classList.remove('hidden');
  }
}

function updateHostAnswerReveal() {
  if (!elements.hostQuestionAnswer || !elements.revealAnswerButton) return;
  if (answerRevealed) {
    elements.hostQuestionAnswer.classList.add('revealed');
    elements.revealAnswerButton.disabled = true;
  } else {
    elements.hostQuestionAnswer.classList.remove('revealed');
    elements.revealAnswerButton.disabled = false;
  }
}

function markQuestionResult(result) {
  if (!activeQuestion) return;
  if (channel) {
    channel.postMessage({ type: 'playResult', result });
  }
  finalizeQuestion();
}

function finalizeQuestion() {
  if (!activeQuestion) return;
  const { categoryIndex, questionIndex } = activeQuestion;
  const question = boardState.categories?.[categoryIndex]?.questions?.[questionIndex];
  if (question) {
    question.revealed = true;
  }
  persistBoardState();
  renderHostBoard();
  if (channel) {
    channel.postMessage({ type: 'closeQuestion', categoryIndex, questionIndex });
    broadcastBoard();
  }
  hideHostQuestionPanel();
}

function playResultOnBoard(result) {
  const media = result === 'correct' ? boardState.correctVideo : boardState.wrongVideo;
  if (media?.dataUrl && elements.resultVideo) {
    elements.resultBanner?.classList.add('hidden');
    elements.resultVideo.src = media.dataUrl;
    elements.resultVideo.classList.remove('hidden');
    elements.resultVideo.currentTime = 0;
    elements.resultVideo.play().catch(() => {});
    elements.resultVideo.onended = () => {
      elements.resultVideo.classList.add('hidden');
      elements.resultVideo.pause();
      elements.resultVideo.removeAttribute('src');
    };
    return;
  }
  if (elements.resultVideo) {
    elements.resultVideo.classList.add('hidden');
    elements.resultVideo.pause();
    elements.resultVideo.removeAttribute('src');
  }
  if (elements.resultBanner) {
    elements.resultBanner.textContent = result === 'correct' ? 'Correct!' : 'Incorrect!';
    elements.resultBanner.style.color = result === 'correct' ? '#1b9b4d' : '#c0392b';
    elements.resultBanner.classList.remove('hidden');
    setTimeout(() => {
      elements.resultBanner.classList.add('hidden');
    }, 2200);
  }
}

function controlTheme(action) {
  if (!elements.themeAudio || !boardState.themeAudio?.dataUrl) return;
  switch (action) {
    case 'play':
      elements.themeAudio.currentTime = 0;
      elements.themeAudio.play().catch(() => {});
      break;
    case 'pause':
      elements.themeAudio.pause();
      break;
    case 'stop':
    default:
      elements.themeAudio.pause();
      elements.themeAudio.currentTime = 0;
      break;
  }
}

function resetRevealedQuestions() {
  boardState.categories.forEach((category) => {
    category.questions.forEach((question) => {
      question.revealed = false;
    });
  });
  persistBoardState();
  renderHostBoard();
  if (channel) {
    channel.postMessage({ type: 'closeQuestion' });
    broadcastBoard();
  }
  hideHostQuestionPanel();
}

function formatValue(value) {
  if (!Number.isFinite(value)) return '';
  return `$${value}`;
}

function buildHostEditor() {
  if (!elements.hostEditor) return;
  elements.hostEditor.innerHTML = '';
  editorRefs.categoryNameInputs = [];
  editorRefs.questionFields = [];

  const customizationHeading = document.createElement('h2');
  customizationHeading.className = 'section-heading';
  customizationHeading.textContent = 'Game customization';
  elements.hostEditor.appendChild(customizationHeading);

  // Title field
  const titleField = createFieldGroup('Game title');
  const titleInput = document.createElement('input');
  titleInput.type = 'text';
  titleInput.value = boardState.title;
  titleInput.addEventListener('input', (event) => {
    boardState.title = event.target.value;
    updateIdentityDisplays();
    persistBoardState();
    broadcastBoard();
  });
  titleField.appendChild(titleInput);
  elements.hostEditor.appendChild(titleField.parent);
  editorRefs.titleInput = titleInput;

  // Logo field
  const logoField = createFieldGroup('Logo image (optional)');
  const logoInput = document.createElement('input');
  logoInput.type = 'file';
  logoInput.accept = 'image/*';
  logoInput.addEventListener('change', (event) => {
    const inputEl = event.target;
    const file = inputEl.files?.[0];
    if (!file) return;
    readFileAsDataUrl(file)
      .then((dataUrl) => {
        boardState.logo = { name: file.name, dataUrl };
        updateIdentityDisplays();
        persistBoardState();
        syncMediaElements();
        broadcastBoard();
      })
      .finally(() => {
        inputEl.value = '';
      });
  });
  const removeLogo = document.createElement('button');
  removeLogo.type = 'button';
  removeLogo.className = 'secondary-button';
  removeLogo.textContent = 'Remove logo';
  removeLogo.addEventListener('click', () => {
    boardState.logo = null;
    updateIdentityDisplays();
    persistBoardState();
    syncMediaElements();
    broadcastBoard();
  });
  const logoInfo = document.createElement('div');
  logoInfo.className = 'file-info';
  editorRefs.logoInfo = logoInfo;
  logoField.appendChild(logoInput);
  logoField.appendChild(removeLogo);
  logoField.appendChild(logoInfo);
  elements.hostEditor.appendChild(logoField.parent);

  // Theme audio field
  const themeField = createFieldGroup('Theme audio (plays on player board)');
  const themeInput = document.createElement('input');
  themeInput.type = 'file';
  themeInput.accept = 'audio/*';
  themeInput.addEventListener('change', (event) => {
    const inputEl = event.target;
    const file = inputEl.files?.[0];
    if (!file) return;
    readFileAsDataUrl(file)
      .then((dataUrl) => {
        boardState.themeAudio = { name: file.name, dataUrl };
        persistBoardState();
        syncMediaElements();
        broadcastBoard();
      })
      .finally(() => {
        inputEl.value = '';
      });
  });
  const themeButtonRow = document.createElement('div');
  themeButtonRow.className = 'panel-actions';
  const playTheme = document.createElement('button');
  playTheme.type = 'button';
  playTheme.className = 'primary-button';
  playTheme.textContent = 'Play theme on board';
  playTheme.addEventListener('click', () => {
    if (channel) channel.postMessage({ type: 'themeControl', action: 'play' });
  });
  const stopTheme = document.createElement('button');
  stopTheme.type = 'button';
  stopTheme.className = 'secondary-button';
  stopTheme.textContent = 'Stop theme';
  stopTheme.addEventListener('click', () => {
    if (channel) channel.postMessage({ type: 'themeControl', action: 'stop' });
  });
  const previewTheme = document.createElement('button');
  previewTheme.type = 'button';
  previewTheme.className = 'secondary-button';
  previewTheme.textContent = 'Preview on host';
  previewTheme.addEventListener('click', () => {
    if (!elements.hostAudioPreview?.src) return;
    elements.hostAudioPreview.currentTime = 0;
    elements.hostAudioPreview.play().catch(() => {});
  });
  const clearTheme = document.createElement('button');
  clearTheme.type = 'button';
  clearTheme.className = 'secondary-button';
  clearTheme.textContent = 'Remove audio';
  clearTheme.addEventListener('click', () => {
    boardState.themeAudio = null;
    persistBoardState();
    syncMediaElements();
    broadcastBoard();
  });
  themeButtonRow.append(playTheme, stopTheme, previewTheme, clearTheme);
  const themeInfo = document.createElement('div');
  themeInfo.className = 'file-info';
  editorRefs.themeInfo = themeInfo;
  themeField.appendChild(themeInput);
  themeField.appendChild(themeInfo);
  themeField.appendChild(themeButtonRow);
  elements.hostEditor.appendChild(themeField.parent);

  // Correct video
  const correctField = createFieldGroup('Correct response video (optional)');
  const correctInput = document.createElement('input');
  correctInput.type = 'file';
  correctInput.accept = 'video/*';
  correctInput.addEventListener('change', (event) => {
    const inputEl = event.target;
    const file = inputEl.files?.[0];
    if (!file) return;
    readFileAsDataUrl(file)
      .then((dataUrl) => {
        boardState.correctVideo = { name: file.name, dataUrl };
        persistBoardState();
        syncMediaElements();
        broadcastBoard();
      })
      .finally(() => {
        inputEl.value = '';
      });
  });
  const correctButtons = document.createElement('div');
  correctButtons.className = 'panel-actions';
  const previewCorrect = document.createElement('button');
  previewCorrect.type = 'button';
  previewCorrect.className = 'secondary-button';
  previewCorrect.textContent = 'Preview video';
  previewCorrect.addEventListener('click', () => {
    previewHostVideo(boardState.correctVideo, 'Correct response video');
  });
  const clearCorrect = document.createElement('button');
  clearCorrect.type = 'button';
  clearCorrect.className = 'secondary-button';
  clearCorrect.textContent = 'Remove video';
  clearCorrect.addEventListener('click', () => {
    boardState.correctVideo = null;
    persistBoardState();
    syncMediaElements();
    broadcastBoard();
  });
  correctButtons.append(previewCorrect, clearCorrect);
  const correctInfo = document.createElement('div');
  correctInfo.className = 'file-info';
  editorRefs.correctInfo = correctInfo;
  correctField.appendChild(correctInput);
  correctField.appendChild(correctInfo);
  correctField.appendChild(correctButtons);
  elements.hostEditor.appendChild(correctField.parent);

  // Wrong video
  const wrongField = createFieldGroup('Wrong response video (optional)');
  const wrongInput = document.createElement('input');
  wrongInput.type = 'file';
  wrongInput.accept = 'video/*';
  wrongInput.addEventListener('change', (event) => {
    const inputEl = event.target;
    const file = inputEl.files?.[0];
    if (!file) return;
    readFileAsDataUrl(file)
      .then((dataUrl) => {
        boardState.wrongVideo = { name: file.name, dataUrl };
        persistBoardState();
        syncMediaElements();
        broadcastBoard();
      })
      .finally(() => {
        inputEl.value = '';
      });
  });
  const wrongButtons = document.createElement('div');
  wrongButtons.className = 'panel-actions';
  const previewWrong = document.createElement('button');
  previewWrong.type = 'button';
  previewWrong.className = 'secondary-button';
  previewWrong.textContent = 'Preview video';
  previewWrong.addEventListener('click', () => {
    previewHostVideo(boardState.wrongVideo, 'Wrong response video');
  });
  const clearWrong = document.createElement('button');
  clearWrong.type = 'button';
  clearWrong.className = 'secondary-button';
  clearWrong.textContent = 'Remove video';
  clearWrong.addEventListener('click', () => {
    boardState.wrongVideo = null;
    persistBoardState();
    syncMediaElements();
    broadcastBoard();
  });
  wrongButtons.append(previewWrong, clearWrong);
  const wrongInfo = document.createElement('div');
  wrongInfo.className = 'file-info';
  editorRefs.wrongInfo = wrongInfo;
  wrongField.appendChild(wrongInput);
  wrongField.appendChild(wrongInfo);
  wrongField.appendChild(wrongButtons);
  elements.hostEditor.appendChild(wrongField.parent);

  const categoriesHeading = document.createElement('h3');
  categoriesHeading.textContent = 'Categories & clues';
  elements.hostEditor.appendChild(categoriesHeading);

  boardState.categories.forEach((category, categoryIndex) => {
    const details = document.createElement('details');
    details.className = 'category-editor';
    details.open = true;
    const summary = document.createElement('summary');
    summary.textContent = `Category ${categoryIndex + 1}`;
    details.appendChild(summary);

    const nameField = createFieldGroup('Category title');
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.value = category.name;
    nameInput.addEventListener('input', (event) => {
      boardState.categories[categoryIndex].name = event.target.value;
      renderHostBoard();
      persistBoardState();
      broadcastBoard();
    });
    nameField.appendChild(nameInput);
    details.appendChild(nameField.parent);
    editorRefs.categoryNameInputs[categoryIndex] = nameInput;

    editorRefs.questionFields[categoryIndex] = [];
    category.questions.forEach((question, questionIndex) => {
      const questionCard = document.createElement('div');
      questionCard.className = 'question-editor';
      const questionHeading = document.createElement('h4');
      questionHeading.textContent = `Question ${questionIndex + 1}`;
      questionCard.appendChild(questionHeading);

      const fieldGrid = document.createElement('div');
      fieldGrid.className = 'field-grid';

      const valueField = createFieldGroup('Value ($)');
      const valueInput = document.createElement('input');
      valueInput.type = 'number';
      valueInput.min = '0';
      valueInput.step = '50';
      valueInput.value = question.value;
      valueInput.addEventListener('input', (event) => {
        const nextValue = Number(event.target.value);
        boardState.categories[categoryIndex].questions[questionIndex].value = Number.isFinite(nextValue)
          ? nextValue
          : 0;
        renderHostBoard();
        persistBoardState();
        broadcastBoard();
      });
      valueField.appendChild(valueInput);
      fieldGrid.appendChild(valueField.parent);

      const promptField = createFieldGroup('Question prompt');
      const promptInput = document.createElement('textarea');
      promptInput.value = question.prompt;
      promptInput.addEventListener('input', (event) => {
        boardState.categories[categoryIndex].questions[questionIndex].prompt = event.target.value;
        persistBoardState();
        broadcastBoard();
      });
      promptField.appendChild(promptInput);
      fieldGrid.appendChild(promptField.parent);

      const answerField = createFieldGroup('Correct answer');
      const answerInput = document.createElement('textarea');
      answerInput.value = question.answer;
      answerInput.addEventListener('input', (event) => {
        boardState.categories[categoryIndex].questions[questionIndex].answer = event.target.value;
        persistBoardState();
        broadcastBoard();
      });
      answerField.appendChild(answerInput);
      fieldGrid.appendChild(answerField.parent);

      questionCard.appendChild(fieldGrid);

      const bonusToggle = document.createElement('label');
      bonusToggle.className = 'toggle-line';
      const bonusCheckbox = document.createElement('input');
      bonusCheckbox.type = 'checkbox';
      bonusCheckbox.checked = question.bonus;
      bonusCheckbox.addEventListener('change', (event) => {
        boardState.categories[categoryIndex].questions[questionIndex].bonus = event.target.checked;
        renderHostBoard();
        persistBoardState();
        broadcastBoard();
      });
      bonusToggle.appendChild(bonusCheckbox);
      bonusToggle.appendChild(document.createTextNode('Mark as bonus question'));
      questionCard.appendChild(bonusToggle);

      details.appendChild(questionCard);
      editorRefs.questionFields[categoryIndex].push({
        valueInput,
        promptInput,
        answerInput,
        bonusCheckbox,
      });
    });

    elements.hostEditor.appendChild(details);
  });

  syncMediaElements();
}

function createFieldGroup(labelText) {
  const parent = document.createElement('div');
  parent.className = 'field-group';
  const label = document.createElement('label');
  label.textContent = labelText;
  parent.appendChild(label);
  return {
    parent,
    appendChild: (child) => parent.appendChild(child),
  };
}

function syncHostEditorFields() {
  if (!isHost) return;
  if (editorRefs.titleInput && document.activeElement !== editorRefs.titleInput) {
    editorRefs.titleInput.value = boardState.title;
  }
  editorRefs.categoryNameInputs.forEach((input, categoryIndex) => {
    if (!input) return;
    if (document.activeElement === input) return;
    input.value = boardState.categories[categoryIndex].name;
  });
  editorRefs.questionFields.forEach((questionList, categoryIndex) => {
    questionList.forEach((refs, questionIndex) => {
      if (refs.valueInput && document.activeElement !== refs.valueInput) {
        refs.valueInput.value = boardState.categories[categoryIndex].questions[questionIndex].value;
      }
      if (refs.promptInput && document.activeElement !== refs.promptInput) {
        refs.promptInput.value = boardState.categories[categoryIndex].questions[questionIndex].prompt;
      }
      if (refs.answerInput && document.activeElement !== refs.answerInput) {
        refs.answerInput.value = boardState.categories[categoryIndex].questions[questionIndex].answer;
      }
      if (refs.bonusCheckbox) {
        refs.bonusCheckbox.checked = boardState.categories[categoryIndex].questions[questionIndex].bonus;
      }
    });
  });
  syncMediaElements();
}

function previewHostVideo(media, label) {
  if (!elements.hostVideoPreview || !elements.hostVideoLabel) return;
  if (!media?.dataUrl) return;
  elements.hostVideoPreview.src = media.dataUrl;
  elements.hostVideoPreview.classList.remove('hidden');
  elements.hostVideoPreview.currentTime = 0;
  elements.hostVideoPreview.play().catch(() => {});
  elements.hostVideoLabel.textContent = label;
  elements.hostVideoLabel.classList.remove('hidden');
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
