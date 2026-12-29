; Tide, part 5 of 9: the conductor and the machines that give each voice its phrases

; how long the shared silence is held before the colour changes, in seconds
#define HOLD #3.5#

; ---------- conductor: space, and the change of colour ----------
instr 1
  giLite CtlI "lite", 0
  NewSection
  krm Ctl "room", 0.5
  gkRoom = krm*2
  ; the counter-voice moves slowly behind you and to the side
  kca oscili 70, 1/53
  gkCntAz = 180 + kca
  ; a change of root or scale has been asked for. Nobody is cut off: each pitched voice
  ; plays its phrase to the end, and then waits instead of resting (its number in giGen
  ; moves on, so the phrase it had planned next is ignored). The textures play on.
  kreq chnget "gather"
  kdone table 7, giGen
  kput[] init 3
  kv = 0
  while kv < 3 do
    if kreq == kdone then
      kput[kv] = 0
    elseif kput[kv] == 0 && gkWait[kv] == 0 && gkRun[kv] == 0 then
      kg table kv, giGen
      tablew kg + 1, kv, giGen
      event "i", 11, 0, 36000, kv, kg + 1
      kput[kv] = 1
    endif
    kv = kv + 1
  od
  ; the shared silence: when counter, bass and chords are all waiting, the textures fade.
  ; After $HOLD seconds the colour changes (it does at no other time), and 1.5 s later
  ; instr 11 has started the voices again and the textures come back.
  kwt init 0
  kback init 0
  kall = (gkWait[0] + gkWait[1] + gkWait[2] > 2.5 ? 1 : 0)
  kwt = (kall == 1 ? kwt + 1/kr : 0)
  kback = (kall == 1 ? 1.5 : kback - 1/kr)
  gkHush port (kback > 0 ? 0 : 1), 0.35, 1
  if kwt > $HOLD then
    event "i", 12, 0, 0.1
    kwt = 0
  endif
  ; tell the page which machines are running
  chnset gkRun[0] + 2*gkRun[1] + 4*gkRun[2] + 8*gkRun[3] + 16*gkRun[4] + 32*gkRun[5] + 64*gkRun[6], "runbits"
endin

instr 12
  NewSection
  gkSec = giSection
endin

; a machine waiting for the structural pause: when the colour has changed, begin again.
; p4 = voice, p5 = its number in giGen when this was planned (see instr 10)
instr 11
  igen table p4, giGen
  if p5 != igen then
    turnoff
  else
    kfrom init -1
    kfrom = (kfrom < 0 ? gkSec : kfrom)
    gkWait[p4] = 1
    if gkSec != kfrom then
      gkWait[p4] = 0
      event "i", 10, 1.5, 1, p4, p5
      turnoff
    endif
  endif
endin

; ---------- machine: one per voice. A phrase, a rest, and again. ----------
; p4 = voice. This instrument stands where a sculpture will: it decides when the
; voice's phrase starts and how long it runs, warns that the pause is coming, and
; rests. A phrase is two passes of the voice's 8-beat rhythm row.
; p5 = the voice's number in giGen when this phrase was planned. If the number has
; moved on since (the page asked everyone to gather), the phrase is out of date.
instr 10
  iv = p4
  igen table iv, giGen
  if p5 != igen then
    turnoff
  else
    iph table iv, giPhN
    tableiw iph + 1, iv, giPhN
    ; each machine is a little slower than the one before, so they drift apart
    ; and come back together (phasing)
    idrift CtlI "drift", 0.5
    irun = 13 + 2.4*idrift*iv
    ibl = irun/16
    ReadRows iv
    iwv table iv*8 + iph % 8, giWaitT
    irest = 1 + 9*iwv
    p3 = irun
    ; after the phrase: rest and begin again, or wait for the structural pause
    if iwv >= 0.95 then
      event_i "i", 11, irun, 36000, iv, igen
    else
      event_i "i", 10, irun + irest, 1, iv, igen
    endif
    ; the counter leads: when it begins a phrase, home moves to a neighbouring note
    ; of the set, and the motif may change a little
    if iv == 0 && iph > 0 then
      ; the next move is drawn from the Markov row of the last one
      ir random 0, 1
      ip0 table giLastMove*3, giMarkov
      ip1 table giLastMove*3 + 1, giMarkov
      im = (ir < ip0 ? 0 : (ir < ip0 + ip1 ? 1 : 2))
      giLastMove = im
      ; in the dark colour a step is a minor third and a skip a tritone, so home
      ; moves round the four tonics of the scale
      iunit = (giColour == 2 ? 2 : 1)
      giRootIdx = (giRootIdx + iunit*(im == 0 ? 1 : (im == 1 ? giSetN - 1 : 2))) % giSetN
      idev random 0, 1
      if idev < 0.5 then
        MutateMotif
      endif
    endif
    ; the second pass varies the motif: as is, upside down, backwards, or a step higher
    ivar random 0, 3.99
    ivar = int(ivar)
    ; the chords begin each phrase from their home position
    if iv == 2 then
      tableiw 0, 8, giGen
    endif
    ; The phrase is played beat by beat (instr 20), 16 beats in all. Each beat reads the
    ; voice's rhythm row and activity when it arrives, so a change on the page is heard
    ; from the next beat. The waves do not play notes; they read their row as a swell.
    if iv != 4 then
      ib = 0
      while ib < 16 do
        event_i "i", 20, 0.1 + ib*ibl, 0.1, iv, igen, int(ib/8), ib % 8, irun, ibl, giRootIdx, ivar, iwv
        ib = ib + 1
      od
    endif
    ; while the phrase runs: tell the others, count the beats, warn of the pause
    kt timeinsts
    krun = (kt < p3 - 3/kr ? 1 : 0)
    gkRun[iv] = krun
    gkBeatV[iv] = int(kt/ibl) % 8
    kwarn limit (kt - (p3 - 3))/3, 0, 1
    gkWarnV[iv] = kwarn*krun
    ; retired by the conductor: stop at once
    kg table iv, giGen
    if kg != igen then
      gkRun[iv] = 0
      gkWarnV[iv] = 0
      turnoff
    endif
  endif
endin
