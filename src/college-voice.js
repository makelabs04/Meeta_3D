// Click-to-speak guidance. No floating text or captions in the 3D scene.
const FEMALE = /female|woman|zira|hazel|susan|samantha|karen|moira|tessa|veena|heera|neerja|pallavi|shruti|swara|jenny|aria|natasha|sonia|monica|raveena|priya|kavya|lekha|sangeeta|kanya|google uk english female/i;
const MALE = /\bmale\b|\bman\b|david|mark|george|daniel|ravi|prabhat|mohan|kumar|ryan|guy|thomas/i;
export class CampusVoice {
  constructor(canvas, model) {
    this.synth = window.speechSynthesis; this.lang = 'en-IN'; this.utterance = null;
    this.selected = null; this.muted = false; this.preference = 'female';
    this.cues = new Map(); this.robots = new Map();
    model.traverse(o => { const cue = o.userData?.meetaVoice; if (cue?.id && cue?.nodeName) { this.cues.set(cue.id, cue); this.robots.set(cue.id, o); } });
  }
  voices() { const base=this.lang.split('-')[0]; return (this.synth?.getVoices() || []).filter(v=>v.lang.toLowerCase().split(/[-_]/)[0]===base); }
  pickVoice() {
    const list=this.voices(); const exact=list.filter(v=>v.lang.toLowerCase().replace('_','-')===this.lang.toLowerCase());
    if(this.preference.startsWith('voice:')) return list.find(v=>v.voiceURI===this.preference.slice(6)) || null;
    const pattern=this.preference==='male'?MALE:FEMALE;
    const preferred=v=>pattern.test(v.name) && (this.preference!=='male'||!FEMALE.test(v.name));
    return exact.find(preferred)||list.find(preferred)||exact.find(v=>v.default)||exact[0]||list[0]||null;
  }
  stop() { const u=this.utterance; this.utterance=null; if(u) this.synth?.cancel(); }
  reset() { this.stop(); this.selected=null; }
  setLanguage(lang) { this.lang=lang; this.stop(); }
  setPreference(value) { if(this.preference!==value){this.preference=value;this.stop();} }
  speak(id) { this.selected=id; const cue=this.cues.get(id); return cue?this.say(cue[this.lang]):'Voice cue unavailable'; }
  say(text) {
    this.stop(); if(this.muted) return 'Voice muted';
    if(!this.synth||!window.SpeechSynthesisUtterance) return 'Browser speech is unavailable';
    if(!text) return 'Voice cue unavailable in this language';
    const voice=this.pickVoice(); if(!voice && this.lang.startsWith('ta') && this.synth.getVoices().length) return 'Tamil voice unavailable; install a Tamil system voice';
    const u=new SpeechSynthesisUtterance(text);u.lang=this.lang;if(voice)u.voice=voice;
    u.rate=.96;u.pitch=1;u.volume=1; this.utterance=u;
    u.onend=()=>{if(this.utterance===u){this.utterance=null;this.onState?.('Guidance complete');}};
    u.onerror=e=>{if(this.utterance===u){this.utterance=null;this.onState?.(`Voice unavailable: ${e.error||'playback failed'}`);}};
    this.synth.resume();this.synth.speak(u);
    return voice?`Playing guidance · ${voice.name}`:'Playing guidance · system default voice';
  }
  dispose(){this.reset();}
}
