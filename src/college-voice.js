// Click-to-speak only. No floating dialogue text or captions.
export class CampusVoice {
  constructor(canvas, model) {
    this.synth = window.speechSynthesis;
    this.lang = 'en-IN'; this.utterance = null;
    this.selected = null; this.muted = false;
    this.cues = new Map(); this.robots = new Map();
    model.traverse(o => {
      const cue = o.userData?.meetaVoice;
      if (cue?.id && cue?.nodeName) {
        this.cues.set(cue.id, cue); this.robots.set(cue.id, o);
      }
    });
  }
  stop() {
    const u = this.utterance; this.utterance = null;
    if (u) this.synth?.cancel();
  }
  reset() { this.stop(); this.selected = null; }
  setLanguage(lang) { this.lang = lang; this.stop(); }
  speak(id) {
    this.stop(); this.selected = id;
    const cue = this.cues.get(id);
    if (!cue) return 'Voice cue unavailable';
    if (this.muted) return 'Voice muted';
    if (!this.synth || !window.SpeechSynthesisUtterance) return 'Browser speech is unavailable';
    const base = this.lang.split('-')[0];
    const list = this.synth.getVoices();
    const voice = list.find(v => v.lang.toLowerCase().replace('_','-') === this.lang.toLowerCase()) || list.find(v => v.lang.toLowerCase().split(/[-_]/)[0] === base);
    if (!voice && base === 'ta' && list.length) return 'Tamil voice unavailable on this device';
    if (!cue[this.lang]) return 'Voice cue unavailable in this language';
    const u = new SpeechSynthesisUtterance(cue[this.lang]);
    u.lang = this.lang; if (voice) u.voice = voice;
    u.rate = 0.98; u.pitch = 1; u.volume = 1;
    this.utterance = u;
    u.onend = () => { if (this.utterance === u) { this.utterance = null; this.onState?.('Guidance complete'); } };
    u.onerror = e => { if (this.utterance === u) { this.utterance = null; this.onState?.(`Voice unavailable: ${e.error || 'playback failed'}`); } };
    this.synth.resume(); this.synth.speak(u);
    return 'Playing guidance';
  }
  dispose() { this.reset(); }
}
