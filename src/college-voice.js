// Browser speech for the voice cues embedded in the updated college GLB.
// No dialogue geometry, labels, captions, or bubbles are created.
export class CampusVoice {
  constructor(canvas, model, getTime, getFloor) {
    this.getTime = getTime; this.getFloor = getFloor;
    this.synth = window.speechSynthesis;
    this.enabled = false; this.lang = 'en-IN'; this.last = ''; this.lastTime = -1;
    let voice = model.userData?.meetaVoice;
    model.traverse(o => { if (!voice && o.userData?.meetaVoice?.cues) voice = o.userData.meetaVoice; });
    this.cues = voice?.cues || []; this.duration = voice?.duration || 48;
    const bar = document.querySelector('.campus-animation-bar');
    if (!bar || !this.cues.length || !this.synth || !window.SpeechSynthesisUtterance) return;
    const wrap = document.createElement('div'); wrap.className = 'campus-play-controls';
    const sel = document.createElement('select'); sel.setAttribute('aria-label','MEETA voice language');
    for (const [v,t] of [['en-IN','English'],['ta-IN','தமிழ்']]) { const o=document.createElement('option'); o.value=v; o.textContent=t; sel.append(o); }
    const btn = document.createElement('button'); btn.type='button'; btn.textContent='Enable MEETA voice'; btn.setAttribute('aria-pressed','false');
    wrap.append(sel,btn); bar.append(wrap); this.wrap=wrap; this.btn=btn;
    this.voices = () => this.synth.getVoices();
    this.chooseVoice = () => {
      const base=this.lang.split('-')[0], list=this.voices();
      return list.find(v => v.lang.toLowerCase()===this.lang.toLowerCase()) || list.find(v=>v.lang.toLowerCase().split(/[-_]/)[0]===base);
    };
    sel.addEventListener('change', () => { this.stop(); this.lang=sel.value; this.last=''; if(this.enabled) this.tick(true); });
    btn.addEventListener('click',()=>{
      this.enabled=!this.enabled; btn.setAttribute('aria-pressed',String(this.enabled)); btn.textContent=this.enabled?'Mute MEETA voice':'Enable MEETA voice';
      this.last=''; if (this.enabled) this.tick(true); else this.stop();
    });
  }
  stop() { if (this.utterance) this.synth?.cancel(); this.utterance=null; }
  reset() { this.stop(); this.last=''; this.lastTime=-1; }
  tick(force=false) {
    if (!this.enabled || !this.cues.length) return;
    const t=((this.getTime()%this.duration)+this.duration)%this.duration;
    if (t+0.1<this.lastTime) this.last='';
    this.lastTime=t;
    const floor=this.getFloor();
    const cue=this.cues.find(c=>t>=c.start && t<c.end && (floor==='campus'||floor===c.floor));
    if (!cue) { this.stop(); return; }
    const key=cue.id+':'+this.lang;
    if(!force && key===this.last) return;
    this.last=key; this.stop();
    const selected=this.chooseVoice?.();
    if(!selected && this.lang==='ta-IN') { this.btn.title='No Tamil speech voice is available on this browser/device.'; return; }
    const u=new SpeechSynthesisUtterance(cue[this.lang]); u.lang=this.lang; if(selected) u.voice=selected;
    u.rate=1.04; u.pitch=1; u.volume=1; this.utterance=u;
    u.onend=()=>{if(this.utterance===u)this.utterance=null;};
    u.onerror=()=>{if(this.utterance===u)this.utterance=null;};
    this.btn.title=''; this.synth.speak(u);
  }
  dispose(){this.stop();this.wrap?.remove(); this.enabled=false;}
}
