// 22 guiding images and four families of 14 editorial lenses.
const groups=[
 ['Guides',`First Light|Start where something changes.
The Gatherer|Collect one detail only you could have noticed.
Night Watch|What have you left unsaid?
The Orchard|Give an abstract idea a physical form.
The Breakwater|Decide which claim the rest of the piece must support.
Old Maps|Question a familiar expression.
Two Voices|Let another point of view answer yours.
Tailwind|Move the strongest verb forward.
Quiet Wing|Trust the reader with one less explanation.
The Lookout|Step back. What does this paragraph do?
Turning Tide|Make the change of direction visible.
The Measure|Keep the scale of the claim close to the evidence.
Inversion|Try the last sentence first.
The Moult|Let go of a line that belongs to an earlier draft.
Confluence|Join two thoughts that belong together.
The Snare|Find a comfortable assumption and test it.
The Fault|Where does the argument break under pressure?
The Beacon|Keep the most specific image in sight.
Low Moon|Name the uncertainty instead of hiding it.
Noon|Read this once in plain daylight. What is it saying?
The Return|Revisit the promise you made in the opening.
Homeward|Leave the reader with an image that lasts.`],
 ['Feathers',`The Quill|Choose a verb with a sharper edge.
The Echo|One copy of a repeated word may be enough.
The Hush|Let a sentence end without explaining its effect.
The Tilt|Keep the point of view steady.
The Name|Use a concrete noun in place of a vague reference.
The Listener|Read the sentence as the person receiving it.
The Mask|Does the voice sound like the speaker?
The Whisper|Lower the volume of an inflated phrase.
The Witness|Say who saw or did this.
The Chorus|Keep the voices distinct.
The Accent|Protect the unusual turn of phrase that sounds like you.
The Courier|Bring the subject closer to the verb.
The Reply|Let the next sentence answer an implied question.
The Soloist|Give one idea the whole sentence.`],
 ['Tides',`The Ripple|Vary two lines that begin alike.
The Breath|Give the reader a natural place to pause.
The Current|Let each sentence carry one detail into the next.
The Reef|Break a long sentence at its natural joint.
The Crossing|Make the transition between thoughts explicit.
The Eddy|Cut the phrase that circles back on itself.
The Channel|Keep parallel phrases in the same form.
The Pulse|Alternate a long line with a short one.
The Wake|Check what a pronoun points back to.
The Drift|Bring a wandering sentence back to its subject.
The Helm|Set the tense and hold it.
The Ferryman|Put the connecting word where the turn happens.
The Harbor|Try a paragraph break here.
The Still Sea|Consider ending a beat earlier.`],
 ['Seeds',`The Kernel|Find the shortest true version of this sentence.
The Pair|Check that the subject and verb agree.
The Sprout|Expand an unfamiliar term on first use.
The Root|Check the spelling of the word carrying the meaning.
The Graft|Join the modifier to the word it describes.
The Husk|Peel away an unnecessary qualifier.
The Cluster|Keep the items in this list consistent.
The Stone|Keep the number and its unit together.
The Leaf|Try a simpler word.
The Stem|Check the form of the main verb.
The Sower|Make a small correction without changing the voice.
The Keeper|Protect names, dates and quoted details.
The Pruner|Remove words that repeat the same idea.
The Harvest|Keep only what helps the reader understand.`],
 ['Signals',`The Spark|Mark the start of the sentence clearly.
The Gap|Leave only the space the words need.
The Compass|Choose a consistent direction for this argument.
The Lantern|Point to the source of the claim.
The Flag|Check whether the reader needs a warning.
The Lens|Replace a generalization with a precise example.
The Bell|Check where the sentence should stop.
The Mirror|Match opening and closing punctuation.
The Window|Make the reason visible before the conclusion.
The Key|Make the intended action easy to find.
The Pilot|Give the reader a clear next step.
The Cartographer|Separate what you know from what you infer.
The Signalman|Make the punctuation carry the right emphasis.
The Horizon|Decide what should stay with the reader.`]
]
export const deck=groups.flatMap(([family,copy])=>copy.split('\n').map(line=>{
  const [name,prompt]=line.split('|')
  return {name,prompt,family}
})).map((card,index)=>({...card,index}))
const ink='#192320',paper='#fcf7e9',red='#ff5437',sky='#7cdff7',lime='#b6ed75',lilac='#c7b4fd',peach='#ffa07d'
const path=(d,c)=>`<path fill="${c}" d="${d}"/>`
const circle=(x,y,r,c)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`
const place=(x,y,s,r,shape,flip=false)=>`<g transform="translate(${x} ${y}) rotate(${r}) scale(${flip?-s:s} ${s})">${shape}</g>`
const repeat=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('')
const star=c=>path('M0-20Q1-1 20 0Q1 1 0 20Q-1 1-20 0Q-1-1 0-20',c)
const leaf=c=>path('M0 0Q-35-19 0-64Q32-29 2-3L1-34Z',c)
const wave=c=>path('M-70 0q14 22 28 0q14 22 28 0q14 22 28 0q14 22 28 0q14 22 28 0v17H-70Z',c)
function bird(body,wing,beak,pose){
  const eye=body===ink?paper:ink
  return path('M-17-1L-49-8-32 4-47 10-18 14Z',body)+
    path('M-29-5Q-10-9 2-21C19-39 38-19 32 1Q23 27-7 22Q-25 18-29-5',body)+
    path('M32-14L50-4 32 0Z',beak)+circle(21,-12,3.8,eye)+
    place(-6,12,.82,pose,leaf(wing))
}
// The guide compositions use custom silhouettes. The four families share
// their own printed motifs, arranged around the changing posture of the bird.
function print(card){
  const i=card.index,suit=i<22?-1:Math.floor((i-22)/14),rank=i<22?i:(i-22)%14
  const colors=[lime,sky,peach,lilac,paper]
  const bg=colors[(i*3+Math.floor(i/7))%5],dark=i%5===2
  const base=dark?ink:bg,fg=dark?paper:ink,accent=colors[(colors.indexOf(bg)+2)%5]
  const sun=(x,y,r,c=red)=>circle(x,y,r,c)
  const stars=(x,y,n,c)=>repeat(n,j=>place(x+j*23,y+(j%2)*13,.38+.18*(j%3),0,star(c)))
  const fan=(n,c)=>repeat(n,j=>place(0,0,.78,360*j/n,leaf(c)))
  const waves=(y,a,b)=>repeat(3,j=>place(90,y+j*12,.93,0,wave(j%2?a:b)))
  const rays=(x,y,n,c)=>repeat(n,j=>place(x,y,1,j*360/n,path('M-3-35L0-58 3-35Z',c)))
  const arch=c=>path('M28 192V98a62 62 0 0 1 124 0v94Z',c)
  const half=c=>path('M-55 0a55 55 0 0 0 110 0Z',c)
  const flight=(x,y,s,r=0,f=false)=>place(x,y,s,r,bird(fg,accent===paper&&dark?lime:accent,red,-48+(i%6)*15),f)
  let art=''
  if(i<22){
    art=[
      sun(95,112,51)+waves(137,sky,paper)+flight(70,94,1,-24),
      place(90,125,1,0,fan(7,red))+flight(111,108,.93)+stars(35,51,2,ink),
      sun(82,93,54,sky)+sun(105,75,47,base)+stars(48,58,4,paper)+flight(103,153,.96),
      place(61,168,1.6,-5,leaf(ink))+sun(128,85,25)+sun(122,143,27,lime)+flight(72,99,.92,-9),
      path('M25 180V145H57V105H90V70H120V42H151V180Z',red)+flight(69,101,.85,-28),
      arch(sky)+path('M49 85L87 65 113 76 137 59V145L109 164 79 152 47 166Z',paper)+flight(87,126,1),
      sun(90,127,58,paper)+flight(56,108,.68,12)+flight(122,155,.69,-20,true)+stars(82,61,2,red),
      repeat(4,j=>place(77,68+j*27,1,-15,path('M-56 0H55L34 12H-56Z',j%2?red:lime)))+flight(104,133,1.06,-16),
      sun(90,98,57,paper)+place(90,156,1,0,half(red))+flight(87,118,1),
      path('M56 186L72 72H104L122 186Z',paper)+sun(87,69,22)+flight(97,128,.92,7,true),
      sun(90,121,58,sky)+waves(122,paper,red)+flight(93,102,.86,-33),
      path('M90 73L133 185H47Z',red)+place(90,106,1.15,-12,path('M-60-4H60V4H-60Z',ink))+flight(57,88,.68)+sun(130,73,18,ink),
      sun(90,113,60,red)+flight(96,99,1,175)+stars(44,170,4,fg),
      repeat(4,j=>place(50+j*29,173-j*10,.8,-20,leaf(j%2?paper:red)))+flight(105,81,1,-13),
      place(75,116,1,90,half(sky))+place(105,116,1,-90,half(lime))+flight(90,124,1),
      repeat(5,j=>circle(90,116,66-11*j,j%2?base:red))+flight(88,113,.89,-32),
      path('M94 36L42 123H88L58 193 146 87H96L125 36Z',red)+flight(67,130,.84,-12),
      place(88,92,2.7,0,star(paper))+stars(36,64,2,lime)+flight(99,159,.99,-10),
      sun(90,91,51,ink)+sun(72,75,43,base)+waves(144,red,sky)+flight(85,123,1),
      rays(90,108,16,red)+sun(90,108,36)+flight(91,146,1.17),
      arch(red)+place(83,144,.88,0,half(lime))+flight(119,98,.86,7,true)+flight(51,71,.47),
      sun(89,106,61,paper)+path('M26 141L87 85 151 141V180H26Z',red)+flight(96,117,1.1,-14)
    ][i]
  }else{
    const motif=[leaf(red),wave(sky),leaf(lime),star(red)][suit]
    const field=dark?'#33443f':paper===base?lilac:paper
    const setting=[
      ()=>place(90,115,1.15,rank*21,fan(5+rank%5,field)),
      ()=>sun(90,107,59,field)+waves(136,red,sky),
      ()=>arch(field)+place(90,138,1,0,half(red)),
      ()=>rays(90,110,8+rank%9,fg)+sun(90,110,48,field)
    ][suit]
    art=setting()+repeat(rank+1,j=>{
      const rad=2*Math.PI*j/(rank+1)+rank*.37
      const size=[.27,.13,.24,.45][suit]
      return place(90+58*Math.cos(rad),113+69*Math.sin(rad),size,rad*57.2958+90,motif)
    })
    art+=flight(90+10*Math.sin(rank),118+8*Math.cos(rank),.88+rank*.018,(rank%5-2)*13,rank%2===1)
  }
  return `<rect x="1" y="1" width="178" height="254" rx="13" fill="${base}" stroke="${ink}"/>
    <rect x="9" y="9" width="162" height="238" rx="7" fill="none" stroke="${fg}" stroke-opacity=".46"/>
    <g fill="${fg}" font-family="monospace" font-size="10"><text x="19" y="27">${String(i+1).padStart(2,'0')}</text><text text-anchor="end" x="161" y="27">${card.family.toUpperCase()}</text></g>
    ${art}<path d="M18 207H162" stroke="${fg}" stroke-opacity=".46"/>
    <text text-anchor="middle" x="90" y="232" font-family="Georgia,serif" font-size="17" fill="${fg}">${card.name}</text>`
}
export function illustration(card){
  return `<svg viewBox="0 0 180 256" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${card.name}">${print(card)}</svg>`
}
