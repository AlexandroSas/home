// EN / IT switch. Elements with data-i18n="key" get their text (HTML allowed) replaced.
// Toggle button: <button id="lang-toggle">. Choice is saved in localStorage.

const dict = {
  en: {
    // index
    'hero.tagline': 'Creative work, built in 3D.',
    'hero.hint': 'Move to steer the field. Click to send a ripple.',
    'hero.link': "How it's built ↓",
    'fx.title': "Effects",
    'fx.reset': "Reset",
    'fx.shape': "Shape",
    'fx.shape.sphere': "Sphere",
    'fx.shape.spiral': "Flat spiral",
    'fx.shape.random': "Random",
    'fx.count': "Points",
    'fx.linksOn': "Show links",
    'fx.pull': "Cursor pull",
    'fx.swirl': "Cursor swirl",
    'fx.reach': "Cursor reach",
    'fx.spring': "Return spring",
    'fx.damping': "Damping",
    'fx.breath': "Breathing",
    'fx.kick': "Ripple kick",
    'fx.ripple': "Ripple speed",
    'fx.linkop': "Link opacity",
    'fx.size': "Point size",
    'fx.spin': "Spin",
    'fx.step': "Spiral step (deg)",
    'say.1': "1 · Definition. The positive number that solves x² = x + 1.",
    'say.2': "2 · Key property. Squaring φ adds 1 to φ. Everything below follows from this.",
    'say.3': "3 · Reciprocal. 1 divided by φ gives φ − 1 ≈ 0.618. This number sets the colour steps.",
    'say.4': "6 · Why φ matters. Neighbour ratios of Fibonacci numbers converge to φ. Watch it in the demo below.",
    'say.5': "5 · Fibonacci. Each number is the sum of the two before it.",
    'say.6': "Radius grows with √i, so points spread evenly.",
    'say.7': "Angle: each point turns one golden step more.",
    'say.8': "Height: equal-area slices from pole to pole.",
    'say.9': "Ring radius at that height, on a unit sphere.",
    'say.10': "Longitude: each point turns one golden angle.",
    'say.11': "Convert ring and height to x, y, z.",
    'say.12': "Falloff: 1 near the cursor, 0 far away.",
    'say.13': "Squaring makes the fade softer at the edge.",
    'say.14': "Colour: hue steps by the golden conjugate.",
    'say.15': "Links join each point to the ones 8 and 13 steps ahead.",
    'say.16': "Spring: pull velocity toward target, then damp it.",
    'say.17': "Move by the new velocity.",
    'say.18': "Scale so motion matches at any frame rate.",
    'say.19': "Per-frame damping, raised to the frame-rate factor.",
    'say.20': "Clamp: big time jumps are cut so the sim stays stable.",
    'say.21': "Breathing: sine wave, ±2 % size, phase per point.",
    'say.22': "Points on the ray from the origin.",
    'say.23': "Where the ray hits the plane z = 0.",
    'say.24': "Plane normal: straight up the z axis.",
    'say.25': "Falloff: 1 at the cursor, 0 at radius R.",
    'say.26': "Effect only inside radius R.",
    'say.27': "Push toward the cursor plus a swirl at right angles.",
    'say.28': "Direction from particle to cursor.",
    'say.29': "Ring k grows linearly from its own click time t_k.",
    'say.30': "Only points inside the ring get pushed.",
    'say.31': "Heights add. Where rings cross, the sum is taller.",
    'say.32': "4 · Golden angle. Built from the reciprocal in line 3. Spaces the sphere points without repeating (step 05).",
    'key.1': "<span class=\"hl-b\">Highlighted</span>: the constants φ and the golden angle θ<sub>g</sub>. Everything else is plain. Each line uses the one above.",
    'key.2': "<span class=\"hl-a\">c</span> scale constant. <span class=\"hl-c\">i</span> point index. <span class=\"hl-d\">θ<sub>step</sub></span> angle added per point (the golden angle, 137.5°). Radius grows with √i, so points fill the disc evenly.",
    'key.3': "<span class=\"hl-c\">N</span> total points. <span class=\"hl-c\">i</span> index from 0 to N − 1. <span class=\"hl-a\">R</span> sphere radius. <span class=\"hl-b\">φ<sub>g</sub></span> golden angle ≈ 2.39996 rad. <span class=\"hl-d\">θ<sub>i</sub></span> angle of point i. y is the height, r the ring radius at that height.",
    'key.4': "<span class=\"hl-c\">d</span> distance to the cursor. a(d) is 1 at the cursor and 0 far away. α = a² makes the edge fade softly. <span class=\"hl-b\">φ</span> sets the hue steps. Links join each point to the one 8 and 13 steps ahead (Fibonacci offsets).",
    'key.5': "<span class=\"hl-c\">t</span> frame. <span class=\"hl-a\">δ</span> damping (keeps energy from growing). <span class=\"hl-a\">k</span> spring stiffness. <span class=\"hl-a\">h</span> target height, <span class=\"hl-a\">x</span> position, <span class=\"hl-a\">v</span> velocity. Each frame: push velocity toward the target, then move.",
    'key.6': "<span class=\"hl-c\">b</span> size multiplier of point i at time t. The 0.02 means the size changes by ±2 %. Each point has its own phase (0.07 i), so the wave travels across the sphere.",
    'key.7': "<span class=\"hl-c\">t</span> distance along the ray from origin <span class=\"hl-c\">o</span> in direction <span class=\"hl-c\">d</span>. <span class=\"hl-d\">n</span> = (0, 0, 1) is the normal of the flat plane z = 0 that the cursor hits. f is the falloff: 1 at the cursor, 0 at radius R.",
    'key.8': "<span class=\"hl-a\">P</span> pull toward the cursor. <span class=\"hl-a\">W</span> swirl strength. <span class=\"hl-c\">d</span> = c − x points from the particle x to the cursor c. Falloff f limits the effect to the area near the cursor.",
    'key.9': "<span class=\"hl-d\">ρ</span> ring radius, grows with time at speed u. <span class=\"hl-c\">t</span><sub>0</sub> click time. w ring width. K kick strength. The cosine gives a smooth bump across the ring.",
    'theme.violet': 'Violet & gold', 'theme.ocean': 'Ocean & coral', 'theme.forest': 'Forest & mint', 'theme.contrast': 'High contrast', 'theme.crimson': 'Crimson & silver', 'theme.indigo': 'Indigo & rose',
    'cvd.none': 'Colour vision: normal', 'cvd.protan': 'Protanopia (red-blind)', 'cvd.deutan': 'Deuteranopia (green-blind)', 'cvd.tritan': 'Tritanopia (blue-blind)', 'cvd.achro': 'Greyscale',

    // docs: nav and header
    'nav.home': '← Home',
    'nav.contents': 'Contents',
    'nav.1': '01 Requirements', 'nav.2': '02 Stack', 'nav.3': '03 Layout',
    'nav.4': '04 Golden ratio', 'nav.5': '05 Geometry', 'nav.6': '06 Look',
    'nav.7': '07 Physics', 'nav.8': '08 Mouse', 'nav.9': '09 Deploy',
    'hdr.kicker': 'Build log',
    'hdr.title': "How it's built",
    'hdr.intro': 'One page, one scene, one idea: the golden ratio drives the geometry, the colour, the motion and the spacing. Each step below has the requirement, the code from the real source, the maths, and a small demo you can play with. Demos run only while on screen.',
    'label.1': 'Step 01', 'label.2': 'Step 02', 'label.3': 'Step 03', 'label.4': 'Step 04', 'label.5': 'Step 05',
    'label.6': 'Step 06', 'label.7': 'Step 07', 'label.8': 'Step 08', 'label.9': 'Step 09',

    // 01 requirements
    's1.title': 'Requirements',
    's1.sub': 'Six goals. Each one shaped a decision below.',
    'r.t.1': 'Personal page', 'r.x.1': 'Name, one line, links to my profiles.',
    'r.t.2': 'Static hosting', 'r.x.2': 'Runs on GitHub Pages. No server. Built by a workflow on push.',
    'r.t.3': 'Three.js visual', 'r.x.3': 'A 3D scene that answers the mouse.',
    'r.t.4': 'Calm motion', 'r.x.4': 'Interactive, never chaotic. Text stays readable on top.',
    'r.t.5': 'No model files', 'r.x.5': 'Everything is generated in code. Nothing to download.',
    'r.t.6': 'Phone friendly', 'r.x.6': 'Layout works from 320 px up. Motion is pointer-driven.',

    // 02 stack
    's2.title': 'Stack and setup',
    's2.sub': 'Each tool has one job.',
    'st.t.1': 'Vite', 'st.x.1': 'Dev server and bundler. Builds two pages: <code>index.html</code> and <code>docs.html</code>.',
    'st.t.2': 'Three.js', 'st.x.2': 'WebGL: points, lines, raycasting, the render loop.',
    'st.t.3': 'Tailwind CSS v4', 'st.x.3': 'Utility classes in the HTML. Plain CSS only for code blocks.',
    'st.t.4': 'KaTeX + highlight.js', 'st.x.4': 'Formulas typeset in the browser. Snippets coloured on this page.',

    // 03 layout
    's3.title': 'Layout: canvas behind, text on top',
    's3.p': 'The canvas is fixed and fills the window. Text layers sit above it. The hero ignores pointer events so the mouse reaches the canvas; only the links turn them back on.',
    's3.l1': 'z-10 · hero text and links',
    's3.l2': 'z-0 · canvas#scene',
    's3.l3': 'body · --bg',
    's3.h1': 'pointer-events-none, links auto',
    's3.h2': 'position: fixed; inset: 0',
    's3.h3': 'background',

    // 04 golden ratio
    's4.title': 'The golden ratio',
    's4.p': "Six lines, read top to bottom. Line 1 defines φ. Line 2 is the rule φ obeys. Line 3 gives its reciprocal. Line 4 turns that into the golden angle for the sphere. Lines 5 and 6 show the Fibonacci link, the reason φ appears in growth. Raise the number of terms in the demo to see line 6.",
    'dm.fib.h1': 'Interactive · Fibonacci ratio', 'dm.fib.h2': 'drag to change the terms',
    'dm.terms': 'Terms',

    // 05 geometry
    's5.title': 'Geometry: spirals and a sphere',
    's5.p': 'Rotating by the golden angle is the most irrational turn there is, so no two steps line up. Plants use the same trick for seeds. Start with the flat version: radius grows with √i, angle steps by a fixed θ.',
    'dm.phy.h1': 'Interactive · phyllotaxis', 'dm.phy.h2': 'change the step angle',
    'dm.step': 'Step',
    'dm.btn.gold': 'golden 137.508°', 'dm.btn.3': '120° · 3 arms', 'dm.btn.4': '90° · 4 arms',
    's5.h3': 'Sphere: equal bands, golden steps',
    's5.p2': 'To spread N points over a sphere, split the height into N equal slices. Each slice has the same area, so the points do not bunch at the poles. Then step around the axis by the golden angle.',
    'dm.sph.h1': 'Interactive · sphere', 'dm.sph.h2': 'golden vs random, N, links',
    'dm.n': 'Points N', 'dm.layout': 'Layout',
    'dm.opt.golden': 'golden angle', 'dm.opt.random': 'random', 'dm.links': 'links F = 8, 13',

    // 06 look
    's6.title': 'The look: glow, colour, links',
    's6.p': 'Each point is a soft sprite drawn with additive blending, so overlap makes it brighter. The falloff is a smoothstep, squared for alpha. Colour hue is spaced by the golden conjugate, so neighbours never match. Links join points at Fibonacci offsets 8 and 13, with no wrap-around across the index seam.',
    'dm.glow.h1': 'Interactive · glow and falloff', 'dm.glow.h2': 'overlap the sprites',
    'dm.spacing': 'Spacing',

    // 07 physics
    's7.title': 'Physics: spring and damping',
    's7.p': 'Every point keeps a position x and a velocity v. A spring pulls x home. Damping removes energy each frame so the motion settles. The integrator is semi-implicit Euler: update velocity first, then position with the new velocity. Drag the sliders and watch one point ring down.',
    'dm.spr.h1': 'Interactive · one particle', 'dm.spr.h2': 'stiffness k, damping δ',
    'dm.k': 'Stiffness k', 'dm.d': 'Damping δ',
    's7.p2': 'The breathing term gives each point its own slow pulse, so the sphere never looks frozen.',

    // 08 mouse
    's8.title': 'Mouse: ray, plane, force',
    's8.p': "The cursor becomes a point in 3D by casting a ray from the camera and intersecting the plane z = 0, the field's equator. Points within reach get pulled and swirled. Hover the first demo to see the hit point and its force field.",
    'dm.ray.h1': 'Interactive · cursor on the plane', 'dm.ray.h2': 'hover',
    's8.p2': 'The first term pulls toward the cursor. The second, perpendicular to d, makes the swirl. Both fade to zero at the edge of reach.',
    's8.h3': 'Click ripple',
    's8.p3': 'Each click starts a ring that grows at speed u. A ring adds a cosine height bump to the points it passes, damped by 1/√(1+d). Bumps add linearly: where two rings cross, the height is the sum.',
    'dm.rip.h1': 'Interactive · ripple', 'dm.rip.h2': 'click to fire',

    // 09 deploy
    's9.title': 'Deploy to GitHub Pages',
    's9.p': 'Push to the branch and the workflow does the rest. Vite uses a relative base, so the same build works at <code>user.github.io/&lt;repo&gt;/</code> and on a custom domain.',
    'pipe.push': 'push', 'pipe.install': 'npm ci', 'pipe.build': 'npm run build', 'pipe.upload': 'upload dist/', 'pipe.live': 'Pages live',
    's9.src': 'Source on',
    'footer.back': 'back to home',

    // canvas labels
    'cv.ratio': 'ratio', 'cv.step': 'θ step =', 'cv.radius': 'd: 0 → 0.5 (point radius)',
    'cv.time': 'x(t), 0 → 6 s at 60 fps', 'cv.settle': 'settles ≈',
    'cv.hit': 'hit =', 'cv.move': 'move the cursor here',
    'cv.shell': 'shell radius ρ =', 'cv.fire': 'click the canvas to fire a ripple',
  },

  it: {
    'hero.tagline': 'Lavori creativi, costruiti in 3D.',
    'hero.hint': 'Muovi per guidare il campo. Clicca per inviare un’onda.',
    'hero.link': 'Come è costruito ↓',
    'fx.title': "Effetti",
    'fx.reset': "Ripristina",
    'fx.shape': "Forma",
    'fx.shape.sphere': "Sfera",
    'fx.shape.spiral': "Spirale piatta",
    'fx.shape.random': "Casuale",
    'fx.count': "Punti",
    'fx.linksOn': "Mostra link",
    'fx.pull': "Attrazione cursore",
    'fx.swirl': "Vortice cursore",
    'fx.reach': "Raggio cursore",
    'fx.spring': "Molla di ritorno",
    'fx.damping': "Smorzamento",
    'fx.breath': "Respiro",
    'fx.kick': "Spinta onda",
    'fx.ripple': "Velocità onda",
    'fx.linkop': "Opacità link",
    'fx.size': "Dimensione punti",
    'fx.spin': "Rotazione",
    'fx.step': "Passo spirale (gradi)",
    'say.1': "1 · Definizione. Il numero positivo che risolve x² = x + 1.",
    'say.2': "2 · Proprietà chiave. Elevare φ al quadrato equivale ad aggiungere 1 a φ. Il resto deriva da qui.",
    'say.3': "3 · Reciproco. 1 diviso φ dà φ − 1 ≈ 0,618. Questo numero regola i passi di colore.",
    'say.4': "6 · Perché φ conta. I rapporti tra numeri di Fibonacci vicini tendono a φ. Guardalo nella demo qui sotto.",
    'say.5': "5 · Fibonacci. Ogni numero è la somma dei due precedenti.",
    'say.6': "Il raggio cresce con √i, quindi i punti si distribuiscono in modo uniforme.",
    'say.7': "Angolo: ogni punto gira di un passo aureo in più.",
    'say.8': "Altezza: fette di area uguale dal polo al polo.",
    'say.9': "Raggio dell’anello a quell’altezza, su una sfera unitaria.",
    'say.10': "Longitudine: ogni punto gira di un angolo aureo.",
    'say.11': "Converte anello e altezza in x, y, z.",
    'say.12': "Attenuazione: 1 vicino al cursore, 0 lontano.",
    'say.13': "Il quadrato rende la sfumatura più morbida al bordo.",
    'say.14': "Colore: la tinta avanza per il coniugato aureo.",
    'say.15': "I link collegano ogni punto a quelli 8 e 13 passi avanti.",
    'say.16': "Molla: spinge la velocità verso l’obiettivo, poi la smorza.",
    'say.17': "Sposta con la nuova velocità.",
    'say.18': "Scala così il movimento è uguale a ogni frame rate.",
    'say.19': "Smorzamento per frame, elevato al fattore di frame rate.",
    'say.20': "Limite: i salti di tempo grandi vengono tagliati per restare stabili.",
    'say.21': "Respiro: onda sinusoidale, ±2 % di dimensione, fase per punto.",
    'say.22': "Punti sul raggio dall’origine.",
    'say.23': "Dove il raggio colpisce il piano z = 0.",
    'say.24': "Normale del piano: dritta lungo l’asse z.",
    'say.25': "Attenuazione: 1 sul cursore, 0 al raggio R.",
    'say.26': "Effetto solo dentro il raggio R.",
    'say.27': "Spinta verso il cursore più un vortice ad angolo retto.",
    'say.28': "Direzione dalla particella al cursore.",
    'say.29': "L’anello k cresce linearmente dal proprio istante di clic t_k.",
    'say.30': "Solo i punti dentro l’anello vengono spinti.",
    'say.31': "Le altezze si sommano. Dove gli anelli si incrociano, la somma è più alta.",
    'say.32': "4 · Angolo aureo. Nasce dal reciproco della riga 3. Distribuisce i punti della sfera senza ripetizioni (passo 05).",
    'key.1': "<span class=\"hl-b\">Evidenziati</span>: le costanti φ e l’angolo aureo θ<sub>g</sub>. Il resto è neutro. Ogni riga usa quella sopra.",
    'key.2': "<span class=\"hl-a\">c</span> costante di scala. <span class=\"hl-c\">i</span> indice del punto. <span class=\"hl-d\">θ<sub>step</sub></span> angolo aggiunto a ogni punto (angolo aureo, 137,5°). Il raggio cresce con √i, quindi i punti riempiono il disco in modo uniforme.",
    'key.3': "<span class=\"hl-c\">N</span> punti totali. <span class=\"hl-c\">i</span> indice da 0 a N − 1. <span class=\"hl-a\">R</span> raggio della sfera. <span class=\"hl-b\">φ<sub>g</sub></span> angolo aureo ≈ 2,39996 rad. <span class=\"hl-d\">θ<sub>i</sub></span> angolo del punto i. y è l'altezza, r il raggio dell'anello a quell'altezza.",
    'key.4': "<span class=\"hl-c\">d</span> distanza dal cursore. a(d) vale 1 sul cursore e 0 lontano. α = a² sfuma il bordo in modo morbido. <span class=\"hl-b\">φ</span> regola i passi di tinta. I link collegano ogni punto a quello 8 e 13 passi avanti (offset di Fibonacci).",
    'key.5': "<span class=\"hl-c\">t</span> frame. <span class=\"hl-a\">δ</span> smorzamento (evita che l'energia cresca). <span class=\"hl-a\">k</span> rigidità della molla. <span class=\"hl-a\">h</span> altezza obiettivo, <span class=\"hl-a\">x</span> posizione, <span class=\"hl-a\">v</span> velocità. A ogni frame: spingi la velocità verso l'obiettivo, poi muovi.",
    'key.6': "<span class=\"hl-c\">b</span> moltiplicatore di dimensione del punto i al tempo t. Il 0,02 significa ±2 %. Ogni punto ha una fase propria (0,07 i), così l'onda attraversa la sfera.",
    'key.7': "<span class=\"hl-c\">t</span> distanza lungo il raggio dall'origine <span class=\"hl-c\">o</span> in direzione <span class=\"hl-c\">d</span>. <span class=\"hl-d\">n</span> = (0, 0, 1) è la normale del piano z = 0 colpito dal cursore. f è l'attenuazione: 1 sul cursore, 0 al raggio R.",
    'key.8': "<span class=\"hl-a\">P</span> attrazione verso il cursore. <span class=\"hl-a\">W</span> forza del vortice. <span class=\"hl-c\">d</span> = c − x va dalla particella x al cursore c. L'attenuazione f limita l'effetto alla zona vicina al cursore.",
    'key.9': "<span class=\"hl-d\">ρ</span> raggio dell'anello, cresce nel tempo alla velocità u. <span class=\"hl-c\">t</span><sub>0</sub> istante del click. w larghezza dell'anello. K intensità dell'urto. Il coseno dà un rigonfiamento morbido attraverso l'anello.",
    'theme.violet': 'Viola e oro', 'theme.ocean': 'Oceano e corallo', 'theme.forest': 'Foresta e menta', 'theme.contrast': 'Alto contrasto', 'theme.crimson': 'Cremisi e argento', 'theme.indigo': 'Indaco e rosa',
    'cvd.none': 'Vista colori: normale', 'cvd.protan': 'Protanopia (cieco al rosso)', 'cvd.deutan': 'Deuteranopia (cieco al verde)', 'cvd.tritan': 'Tritanopia (cieco al blu)', 'cvd.achro': 'Scala di grigi',

    'nav.home': '← Home',
    'nav.contents': 'Indice',
    'nav.1': '01 Requisiti', 'nav.2': '02 Stack', 'nav.3': '03 Layout',
    'nav.4': '04 Rapporto aureo', 'nav.5': '05 Geometria', 'nav.6': '06 Resa visiva',
    'nav.7': '07 Fisica', 'nav.8': '08 Mouse', 'nav.9': '09 Deploy',
    'hdr.kicker': 'Diario di build',
    'hdr.title': 'Come è costruito',
    'hdr.intro': 'Una pagina, una scena, un’idea: il rapporto aureo guida geometria, colore, movimento e spaziatura. Ogni passo qui sotto mostra il requisito, il codice reale, la matematica e una piccola demo da provare. Le demo girano solo quando sono visibili.',
    'label.1': 'Passo 01', 'label.2': 'Passo 02', 'label.3': 'Passo 03', 'label.4': 'Passo 04', 'label.5': 'Passo 05',
    'label.6': 'Passo 06', 'label.7': 'Passo 07', 'label.8': 'Passo 08', 'label.9': 'Passo 09',

    's1.title': 'Requisiti',
    's1.sub': 'Sei obiettivi. Ognuno ha guidato una decisione qui sotto.',
    'r.t.1': 'Pagina personale', 'r.x.1': 'Nome, una riga e i link ai miei profili.',
    'r.t.2': 'Hosting statico', 'r.x.2': 'Gira su GitHub Pages. Nessun server. Costruito da un workflow a ogni push.',
    'r.t.3': 'Visuale Three.js', 'r.x.3': 'Una scena 3D che risponde al mouse.',
    'r.t.4': 'Movimento calmo', 'r.x.4': 'Interattivo, mai caotico. Il testo resta leggibile sopra.',
    'r.t.5': 'Nessun file modello', 'r.x.5': 'Tutto è generato dal codice. Niente da scaricare.',
    'r.t.6': 'Ottimizzato per il telefono', 'r.x.6': 'Il layout funziona da 320 px in su. Il movimento segue il puntatore.',

    's2.title': 'Stack e setup',
    's2.sub': 'Ogni strumento ha un compito.',
    'st.t.1': 'Vite', 'st.x.1': 'Dev server e bundler. Costruisce due pagine: <code>index.html</code> e <code>docs.html</code>.',
    'st.t.2': 'Three.js', 'st.x.2': 'WebGL: punti, linee, raycasting, il ciclo di rendering.',
    'st.t.3': 'Tailwind CSS v4', 'st.x.3': 'Classi utility nell’HTML. CSS semplice solo per i blocchi di codice.',
    'st.t.4': 'KaTeX + highlight.js', 'st.x.4': 'Formule composte nel browser. Snippet colorati in questa pagina.',

    's3.title': 'Layout: canvas dietro, testo sopra',
    's3.p': 'Il canvas è fisso e riempie la finestra. I livelli di testo stanno sopra. L’hero ignora gli eventi del puntatore, così il mouse raggiunge il canvas; solo i link li riattivano.',
    's3.l1': 'z-10 · testo e link dell’hero',
    's3.l2': 'z-0 · canvas#scene',
    's3.l3': 'body · --bg',
    's3.h1': 'pointer-events-none, link auto',
    's3.h2': 'position: fixed; inset: 0',
    's3.h3': 'sfondo',

    's4.title': 'Il rapporto aureo',
    's4.p': "Sei righe, da leggere dall’alto. La riga 1 definisce φ. La riga 2 è la regola che φ rispetta. La riga 3 dà il suo reciproco. La riga 4 lo trasforma nell’angolo aureo della sfera. Le righe 5 e 6 mostrano il legame con Fibonacci, cioè perché φ compare nella crescita. Aumenta i termini nella demo per vedere la riga 6.",
    'dm.fib.h1': 'Interattivo · rapporto di Fibonacci', 'dm.fib.h2': 'trascina per cambiare i termini',
    'dm.terms': 'Termini',

    's5.title': 'Geometria: spirali e una sfera',
    's5.p': 'Ruotare dell’angolo aureo è la rotazione più irrazionale possibile, quindi due passi non si allineano mai. Le piante usano lo stesso trucco per i semi. Partiamo dalla versione piatta: il raggio cresce con √i, l’angolo avanza di un θ fisso.',
    'dm.phy.h1': 'Interattivo · fillotassi', 'dm.phy.h2': 'cambia l’angolo del passo',
    'dm.step': 'Passo',
    'dm.btn.gold': 'aureo 137.508°', 'dm.btn.3': '120° · 3 bracci', 'dm.btn.4': '90° · 4 bracci',
    's5.h3': 'Sfera: fasce uguali, passi aurei',
    's5.p2': 'Per distribuire N punti su una sfera, dividi l’altezza in N fette uguali. Ogni fetta ha la stessa area, quindi i punti non si accumulano ai poli. Poi avanza attorno all’asse di un angolo aureo.',
    'dm.sph.h1': 'Interattivo · sfera', 'dm.sph.h2': 'aureo o casuale, N, link',
    'dm.n': 'Punti N', 'dm.layout': 'Disposizione',
    'dm.opt.golden': 'angolo aureo', 'dm.opt.random': 'casuale', 'dm.links': 'link F = 8, 13',

    's6.title': 'Resa visiva: bagliore, colore, link',
    's6.p': 'Ogni punto è uno sprite morbido disegnato con blending additivo, quindi la sovrapposizione lo rende più luminoso. Il calo è uno smoothstep, elevato al quadrato per l’alpha. La tinta è spaziata dal coniugato aureo, quindi i vicini non coincidono mai. I link uniscono punti a offset di Fibonacci 8 e 13, senza avvolgimento attraverso la giunzione dell’indice.',
    'dm.glow.h1': 'Interattivo · bagliore e calo', 'dm.glow.h2': 'sovrapponi gli sprite',
    'dm.spacing': 'Distanza',

    's7.title': 'Fisica: molla e smorzamento',
    's7.p': 'Ogni punto mantiene una posizione x e una velocità v. Una molla riporta x a casa. Lo smorzamento toglie energia a ogni frame, così il moto si assesta. L’integratore è Eulero semi-implicito: prima si aggiorna la velocità, poi la posizione con la nuova velocità. Muovi i cursori e guarda un punto oscillare fino a fermarsi.',
    'dm.spr.h1': 'Interattivo · una particella', 'dm.spr.h2': 'rigidità k, smorzamento δ',
    'dm.k': 'Rigidità k', 'dm.d': 'Smorzamento δ',
    's7.p2': 'Il termine di respiro dà a ogni punto un battito lento, così la sfera non sembra mai ferma.',

    's8.title': 'Mouse: raggio, piano, forza',
    's8.p': 'Il cursore diventa un punto 3D lanciando un raggio dalla camera e intersecandolo con il piano z = 0, l’equatore del campo. I punti nel raggio d’azione vengono attratti e ruotati. Passa sulla prima demo per vedere il punto di impatto e il suo campo di forza.',
    'dm.ray.h1': 'Interattivo · cursore sul piano', 'dm.ray.h2': 'passa sopra',
    's8.p2': 'Il primo termine attira verso il cursore. Il secondo, perpendicolare a d, crea la rotazione. Entrambi svaniscono a zero al bordo del raggio d’azione.',
    's8.h3': 'Onda al clic',
    's8.p3': 'Ogni clic avvia un anello che cresce alla velocità u. Ogni anello aggiunge ai punti attraversati un’altezza a campana coseno, smorzata da 1/√(1+d). Le altezze si sommano: dove due anelli si incrociano, l’altezza è la somma.',
    'dm.rip.h1': 'Interattivo · onda', 'dm.rip.h2': 'clicca per lanciare',

    's9.title': 'Deploy su GitHub Pages',
    's9.p': 'Fai push sul branch e il workflow fa il resto. Vite usa una base relativa, quindi la stessa build funziona su <code>user.github.io/&lt;repo&gt;/</code> e su un dominio personale.',
    'pipe.push': 'push', 'pipe.install': 'npm ci', 'pipe.build': 'npm run build', 'pipe.upload': 'carica dist/', 'pipe.live': 'Pages online',
    's9.src': 'Sorgente su',
    'footer.back': 'torna alla home',

    'cv.ratio': 'rapporto', 'cv.step': 'passo θ =', 'cv.radius': 'd: 0 → 0.5 (raggio del punto)',
    'cv.time': 'x(t), 0 → 6 s a 60 fps', 'cv.settle': 'si assesta ≈',
    'cv.hit': 'impatto =', 'cv.move': 'muovi qui il cursore',
    'cv.shell': 'raggio dell’onda ρ =', 'cv.fire': 'clicca il canvas per lanciare un’onda',
  },
}

const KEY = 'site-lang'
let current = localStorage.getItem(KEY) === 'it' ? 'it' : 'en'

export const i18n = {
  get lang() {
    return current
  },
  t(key) {
    return dict[current][key] ?? dict.en[key] ?? key
  },
  apply() {
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.innerHTML = this.t(el.dataset.i18n)
    })
    document.documentElement.lang = current
    const btn = document.querySelector('#lang-toggle')
    if (btn) {
      btn.textContent = current === 'en' ? 'ITA' : 'ENG'
      btn.setAttribute('aria-label', current === 'en' ? 'Passa all’italiano' : 'Switch to English')
    }
  },
  set(lang) {
    current = lang
    localStorage.setItem(KEY, lang)
    this.apply()
    window.dispatchEvent(new Event('langchange'))
  },
  toggle() {
    this.set(current === 'en' ? 'it' : 'en')
  },
}

document.querySelector('#lang-toggle')?.addEventListener('click', () => i18n.toggle())
i18n.apply()
