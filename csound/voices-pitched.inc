; Tide, part 7 of 9: the pitched voices (chords, bass, counter) and the played voice

; levels of the alternatives, set by measurement so each sits where the model it replaces does
#define CH_SIN #3#
#define CH_FM #1.75#
#define BS_SIN #0.7#
#define BS_FM #0.74#
#define CN_SIN #0.8#
#define CN_FM #1#
#define PLAYED #1#

; Three orchestrations of the pitched voices (channel "orch", read at each note, so a change
; is heard from the next note): 0 the physical models, 1 sine waves, 2 FM.

; ---------- chords: slow sine chord tones that swell and fade (scheduled by phrases) ----------
instr 4
  ifreq = cpsmidinn(p4)
  ; each chord tone drifts slowly from one side to the other over its life
  iside random 0, 1
  ioff random 0.28, 0.42
  ipanA = (iside > 0.5 ? 0.5 - ioff : 0.5 + ioff)
  ipanB = 1 - ipanA
  kpan line ipanA, p3, ipanB
  ; binaural: each tone travels 60-140 degrees around the head over its life
  iaz0 random 0, 360
  isweep random 150, 300
  idir random 0, 1
  isweep = (idir > 0.5 ? isweep : -isweep)
  kaz line iaz0, p3, iaz0 + isweep
  kaz wrap kaz, 0, 360
  iel random -10, 25
  iatt = (p3*0.3 < 4 ? p3*0.3 : 4)
  aenv linseg 0, iatt, 1, p3-2*iatt, 1, iatt, 0
  irate random 0.05, 0.2
  kdrift oscili 0.0025, irate
  ktone oscili 0.5, 1/23
  ; an aeolian harp: wind (noise) blows across two strings, each a waveguide
  ; (a delay line with a damping filter, the physical model of a string).
  ; The 3.2-sample term corrects the tuning for the filter's own delay.
  awn noise 1, 0
  ifc = 1/(1/ifreq - 3.2/sr)
  ifc2 = 1/(0.5/ifreq - 3.2/sr)
  iorch CtlI "orch", 0
  if iorch == 1 then
    a1 poscil $CH_SIN, ifreq*(1+kdrift)
    a3 poscil $CH_SIN, ifreq*2
  elseif iorch == 2 then
    a1 foscili $CH_FM, ifreq*(1+kdrift), 1, 2, 0.6 + ktone, giSine
    a3 = 0
  else
    a1 wguide1 awn, ifc*(1+kdrift), 2000 + 1400*ktone, 0.99
    a3 wguide1 awn, ifc2, 2600, 0.985
  endif
  a1 dcblock2 a1
  a3 dcblock2 a3
  kbin Ctl "bin", 1
  kbin port kbin, 0.3
  kvg VGain 2
  ; airy upper shimmer (only in 3D): gives the ear something above 2 kHz to track
  aair noise 1, 0
  aair butbp aair, ifreq*8, ifreq*1.5
  aair = aair * (0.5 + 0.5*ktone) * 0.35 * kbin
  asig = (a1*1.6 + a3*0.5*(0.6 + ktone) + aair) * aenv * 0.022 * kvg
  Place asig, kaz, iel, kpan, 0.6, 0.5, 0.7, 1, 1.25
endin

; ---------- bass: a long low string, plucked ----------
instr 7
  ifreq = cpsmidinn(p4)
  irel = (p3*0.4 < 1.8 ? p3*0.4 : 1.8)
  ; a waveguide string plucked near its end and heard from a third of the way along
  iorch CtlI "orch", 0
  if iorch == 1 then
    a1 poscil $BS_SIN, ifreq
    a2 poscil $BS_SIN*0.3, ifreq*2
    apl = a1 + a2
  elseif iorch == 2 then
    kndx expseg 2.5, p3, 0.3
    apl foscili $BS_FM, ifreq, 1, 1, kndx, giSine
  else
    apl wgpluck2 0.85, 1, ifreq, 0.33, 0.6
  endif
  apl butlp apl, ifreq*7
  ; the model rings almost for ever: let it die away over the note
  aenv expseg 1, p3, 0.15
  afade linseg 0, 0.01, 1, p3-irel-0.01, 1, irel, 0
  kvg VGain 1
  asig = apl*aenv*afade*p5*kvg*2.6
  ; low notes carry little direction: the bass stays centred, with a little room
  gaDryL = gaDryL + asig*0.55
  gaDryR = gaDryR + asig*0.55
  gaRevL = gaRevL + asig*0.12
  gaRevR = gaRevR + asig*0.12
endin

; ---------- counter: a bowed string, warm, behind you ----------
instr 9
  ifreq = cpsmidinn(p4)
  iatt = (p3*0.3 < 0.5 ? p3*0.3 : 0.5)
  irel = (p3*0.45 < 1.5 ? p3*0.45 : 1.5)
  aenv linseg 0, iatt, 1, p3-iatt-irel, 0.8, irel, 0
  ; a waveguide model of a bowed string, with a slow gentle vibrato
  iorch CtlI "orch", 0
  if iorch == 1 then
    kvib poscil 0.004, 4.6
    a1 poscil $CN_SIN, ifreq*(1+kvib)
    a2 poscil $CN_SIN*0.25, ifreq*2*(1+kvib)
    abow = a1 + a2
  elseif iorch == 2 then
    kvib poscil 0.004, 4.6
    abow foscili $CN_FM, ifreq*(1+kvib), 1, 1, 1.4, giSine
  else
    abow wgbow 1, ifreq, 3, 0.127236, 4.6, 0.004, giSine, 30
  endif
  ; kept dark and a little distant
  abow butlp abow, ifreq*2.5
  abow dcblock2 abow
  kvg VGain 0
  asig = abow*aenv*p5*kvg*1.1
  Place asig, gkCntAz, 0, 0.5 + 0.4*sin(gkCntAz*$M_PI/180), 0.55, 0.6, 0.9, 1, 1.4
endin

; ---------- played: one note from a keyboard, in front of you ----------
; The page sends a held note (p3 < 0) for a MIDI key or a typing key, and ends it on release.
; In Csound on its own, a MIDI keyboard plays it (massign in tide.csd).
; p4 = MIDI note, p5 = velocity (0 to 127)
instr 30
  midinoteonkey p4, p5
  ifreq = cpsmidinn(p4)
  iamp = (p5/127)^1.5
  aenv linsegr 0, 0.01, 1, 0.5, 0.45, 1.5, 0
  kbright expseg 3, 0.6, 0.6, 1, 0.6
  asig foscili iamp, ifreq, 1, 1, kbright, giSine
  asig butlp asig, ifreq*6
  Place asig*aenv*$PLAYED, 0, 10, 0.5, 0.6, 0.4, 0.7, 1, 1.3
endin
