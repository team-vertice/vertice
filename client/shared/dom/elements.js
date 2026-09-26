// Referências aos elementos da interface.

function createElements() {
return {
  roomList: document.querySelector("#roomList"),
  roomTitle: document.querySelector("#roomTitle"),
  roomDescription: document.querySelector("#roomDescription"),
  roomCode: document.querySelector("#roomCode"),
  welcomeTitle: document.querySelector("#welcomeTitle"),
  participantCount: document.querySelector("#participantCount"),
  participantWord: document.querySelector("#participantWord"),
  profileInitials: document.querySelector("#profileInitials"),
  participantGrid: document.querySelector("#participantGrid"),
  remoteMediaGrid: document.querySelector("#remoteMediaGrid"),
  muteButton: document.querySelector("#muteButton"),
  muteIcon: document.querySelector("#muteIcon"),
  deafenButton: document.querySelector("#deafenButton"),
  screenButton: document.querySelector("#screenButton"),
  leaveButton: document.querySelector("#leaveButton"),
  connectionStatus: document.querySelector("#connectionStatus"),
  connectionDetail: document.querySelector("#connectionDetail"),
  toast: document.querySelector("#toast"),
  modalBackdrop: document.querySelector("#modalBackdrop"),
  nameForm: document.querySelector("#nameForm"),
  nameInput: document.querySelector("#nameInput"),
  usernameInput: document.querySelector("#usernameInput"),
  passwordInput: document.querySelector("#passwordInput"),
  guestFields: document.querySelector("#guestFields"),
  accountFields: document.querySelector("#accountFields"),
  guestButton: document.querySelector("#guestButton"),
  profileName: document.querySelector("#profileName"),
  createRoomButton: document.querySelector("#createRoomButton"),
  roomCodeButton: document.querySelector("#roomCodeButton"),
  inviteButton: document.querySelector("#inviteButton"),
  settingsButton: document.querySelector("#settingsButton"),
  registerButton: document.querySelector("#registerButton"),
  loginButton: document.querySelector("#loginButton"),
  joinRoomForm: document.querySelector("#joinRoomForm"),
  joinCodeInput: document.querySelector("#joinCodeInput"),
  closeModal: document.querySelector("#closeModal"),
  serverSettings: document.querySelector("#serverSettings"),
  serverInput: document.querySelector("#serverInput"),
  serverSave: document.querySelector("#serverSave"),
  serverLocal: document.querySelector("#serverLocal"),
  serverHint: document.querySelector("#serverHint"),
  audioSettingsButton: document.querySelector("#audioSettingsButton"),
  audioPanel: document.querySelector("#audioPanel"),
  micGain: document.querySelector("#micGain"),
  micGainValue: document.querySelector("#micGainValue"),
  micSensitivity: document.querySelector("#micSensitivity"),
  micSensitivityValue: document.querySelector("#micSensitivityValue"),
  micLevel: document.querySelector("#micLevel"),
  noiseSuppression: document.querySelector("#noiseSuppression"),
  echoCancellation: document.querySelector("#echoCancellation"),
  feedbackGuard: document.querySelector("#feedbackGuard"),
  audioDiagnostico: document.querySelector("#audioDiagnostico"),
  autoGainControl: document.querySelector("#autoGainControl"),
  masterVolume: document.querySelector("#masterVolume"),
  masterVolumeValue: document.querySelector("#masterVolumeValue"),
  volumePanel: document.querySelector("#volumePanel"),
  volumePanelName: document.querySelector("#volumePanelName"),
  volumeVoice: document.querySelector("#volumeVoice"),
  volumeVoiceValue: document.querySelector("#volumeVoiceValue"),
  volumeStream: document.querySelector("#volumeStream"),
  volumeStreamValue: document.querySelector("#volumeStreamValue"),
  volumeStreamField: document.querySelector("#volumeStreamField"),
  volumeMute: document.querySelector("#volumeMute"),
  shareHint: document.querySelector("#shareHint"),
  shareBackdrop: document.querySelector("#shareBackdrop"),
  shareSources: document.querySelector("#shareSources"),
  shareAudioToggle: document.querySelector("#shareAudioToggle"),
  shareAudioNote: document.querySelector("#shareAudioNote"),
  shareAudioOutput: document.querySelector("#shareAudioOutput"),
  shareOutputField: document.querySelector("#shareOutputField"),
  shareResolution: document.querySelector("#shareResolution"),
  shareAudioBitrate: document.querySelector("#shareAudioBitrate"),
  shareFrameRate: document.querySelector("#shareFrameRate"),
  shareConfirm: document.querySelector("#shareConfirm"),
  shareCancel: document.querySelector("#shareCancel"),
  shareClose: document.querySelector("#shareClose"),
};

// ---- volumes locais ----
//
// Cada participante chega com duas tracks de áudio: a voz (m-line 0) e o som
// da transmissão dele (m-line 1). Cada uma tem o próprio ganho, e tudo passa
// por um ganho geral antes da saída. Nada disso viaja pela rede: é só o que
// esta máquina ouve.
// Qualidade da transmissão: a altura limita a resolução e o fps a fluidez.
// A banda máxima acompanha a escolha, senão o navegador insiste em mandar
// mais do que a rede aguenta e a imagem trava.
}



export function initializeElements() {
  globalThis.elements = createElements();
  return globalThis.elements;
}
