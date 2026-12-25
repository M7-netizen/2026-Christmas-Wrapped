// Motion and touch for the chapters after the trips. Each part also works without it: content shows in place.
const recap = document.querySelector('.recap')
const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)')
const clamp01 = value => Math.min(1, Math.max(0, value))
const easeOutCubic = value => 1 - (1 - value) ** 3
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

const pollKey = 'recap-2026-polls'
const readStore = key => { try { return JSON.parse(localStorage.getItem(key)) ?? {} } catch { return {} } }
const writeStore = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* private mode: keep going without saving */ } }

if (recap) {
  recap.classList.add('js-ready')
  startLines()
  startTrips()
  startMotion()
  startReveals()
  startCounters()
  startTwoWays()
  startDesaru()
  startBusy()
  startCalendars()
  startQuarrels()
  startPolls()
  startFeedback()
  startGift()
}

/**
 * The line between chapters. Its route is worked out from the real layout, so it only ever runs through blank space:
 * across a chapter's empty top and bottom padding, and down a lane in the side margin. It draws itself once, by time,
 * when its chapter arrives, so nothing about it depends on the scroll position.
 */
function startLines() {
  const lines = [...recap.querySelectorAll('.chapter-line')].map(svg => ({
    svg,
    section: svg.parentElement,
    gradient: svg.querySelector('linearGradient'),
    paths: [...svg.querySelectorAll('.chapter-line-path')].map(path => ({path, source: path.getAttribute('d')}))
  }))
  // A multi-part line shares 1.8 s between its parts, unless it states how long each one takes.
  const timesOf = line => line.svg.dataset.times?.split(' ').map(Number) ?? line.paths.map(() => 1.8 / line.paths.length)
  const scale = (source, width, height) => {
    let axis = 0
    return source.replace(/-?\d*\.?\d+/g, number => String(Number(number) * (axis++ % 2 ? height : width) / 100))
  }
  const round = value => Math.round(value * 10) / 10
  // Vertical cubic between two points that leaves and arrives straight up and down.
  const link = (x1, y1, x2, y2) => `C${round(x1)} ${round(y1 + (y2 - y1) * .5)} ${round(x2)} ${round(y2 - (y2 - y1) * .5)} ${round(x2)} ${round(y2)}`

  // Top and bottom of everything visible in the chapter (text, art, calendar cells), relative to the chapter.
  function contentSpan(section, top, skipReplay) {
    let first = Infinity
    let last = -Infinity
    for (const element of section.querySelectorAll('*')) {
      if (element.closest('.chapter-line') || (element.closest('svg') && element.tagName !== 'svg')) continue
      // The replay button sits in the far corner, away from a left-hand lane; counting it would squeeze the exit bend into its last few pixels.
      if (skipReplay && element.closest('.replay')) continue
      if (element.children.length && element.tagName !== 'svg') continue
      const box = element.getBoundingClientRect()
      if (!box.width || !box.height) continue
      first = Math.min(first, box.top - top)
      last = Math.max(last, box.bottom - top)
    }
    return [first, last]
  }

  // Where a lane line runs and how much blank page it has to bend in, at the top and the bottom of its chapter.
  function laneMetrics(line, width, height, top) {
    const {lane} = line.svg.dataset
    const [first, last] = contentSpan(line.section, top, lane === 'left')
    const custom = Number(line.svg.dataset.laneX)
    const x = custom ? width * custom / 100 : lane === 'left' ? width * .035 : width * .965
    const start = Math.max(width * .05, first - width * .035)
    const end = Math.min(height - width * .05, last + width * .035)
    return {x, start, end}
  }

  function lanePath(line, width, height, top, metrics, fromX, toX) {
    const {x, start, end} = metrics
    // A line that must sit deeper in the page than the title's margin keeps to the margin beside the title, then slides over below it.
    const beside = line.svg.dataset.laneJog && line.section.querySelector(line.svg.dataset.laneJog)
    if (beside) {
      const edge = width * .035
      const jogTop = beside.getBoundingClientRect().bottom - top
      const jogEnd = jogTop + width * .34
      return `M${round(fromX)} 0 ${link(fromX, 0, edge, start)} L${round(edge)} ${round(jogTop)} ${link(edge, jogTop, x, jogEnd)} L${round(x)} ${round(end)} ${link(x, end, toX, height)}`
    }
    return `M${round(fromX)} 0 ${link(fromX, 0, x, start)} L${round(x)} ${round(end)} ${link(x, end, toX, height)}`
  }

  // Between two neighbouring lane chapters the seam sits where both bends have the same slope: the blank page each one has to bend in decides how far across it goes.
  function seams() {
    const metrics = new Map()
    for (const line of lines) {
      if (line.svg.dataset.line !== 'lane' || line.svg.dataset.laneJog) continue
      const box = line.section.getBoundingClientRect()
      if (box.width && box.height) metrics.set(line, {...laneMetrics(line, box.width, box.height, box.top), height: box.height})
    }
    const seamTo = new Map()
    const seamFrom = new Map()
    lines.forEach((line, index) => {
      const next = lines[index + 1]
      const a = metrics.get(line)
      const b = next && metrics.get(next)
      if (!a || !b || line.section.nextElementSibling !== next.section) return
      const above = a.height - a.end
      const x = a.x + (b.x - a.x) * above / (above + b.start)
      seamTo.set(line, x)
      seamFrom.set(next, x)
    })
    return {metrics, seamTo, seamFrom}
  }

  function layout() {
    const {metrics, seamTo, seamFrom} = seams()
    for (const line of lines) {
      const box = line.section.getBoundingClientRect()
      const {width, height, top} = box
      if (!width || !height) continue
      line.svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
      line.gradient.setAttribute('y2', height)
      const mode = line.svg.dataset.line
      const stroke = Math.max(1.6, Number(line.svg.dataset.lineWidth) * width / 390)
      line.paths.forEach((item, index) => {
        const d = mode === 'lane' ? lanePath(line, width, height, top, metrics.get(line) ?? laneMetrics(line, width, height, top), seamFrom.get(line) ?? width * Number(line.svg.dataset.from) / 100, seamTo.get(line) ?? width * Number(line.svg.dataset.to) / 100)
            : scale(item.source, width, height)
        item.path.setAttribute('d', d)
        item.path.style.strokeWidth = stroke
        if (line.paths.length > 1) {
          item.path.style.transitionDuration = `${timesOf(line)[index]}s`
          item.path.style.transitionTimingFunction = index ? 'cubic-bezier(.2, .6, .3, 1)' : 'cubic-bezier(.6, 0, .8, .6)'
          // A timed line (the ribbon) keeps an even pace into its knot and through the bow.
          if (line.svg.dataset.times && index < 2) item.path.style.transitionTimingFunction = index ? 'cubic-bezier(.35, .25, .55, 1)' : 'cubic-bezier(.45, 0, .7, .7)'
        }
        const length = item.path.getTotalLength()
        item.path.style.strokeDasharray = `${length} ${length + 4}`
        item.path.style.strokeDashoffset = line.svg.classList.contains('is-drawn') ? 0 : length
      })
    }
    // A chapter that draws part of its own line must trim this one again straight away, or both show.
    recap.dispatchEvent(new Event('lines-drawn'))
  }
  let queued = false
  const relayout = () => {
    if (queued) return
    queued = true
    requestAnimationFrame(() => { queued = false; layout() })
  }
  addEventListener('resize', relayout)
  new ResizeObserver(relayout).observe(recap)
  layout()
  // Once layout has settled (fonts, images), draw each line when its chapter comes into view.
  if (document.fonts?.ready) document.fonts.ready.then(relayout)
  addEventListener('load', relayout)
  // A line walks every time its page is turned to: from the top going down, from the bottom coming back up.
  // Very tall pages (the questionnaire) and the cover-to-trip strand follow the scroll instead (followScroll).
  const tall = line => line.section.id === 'feedback'
  const jump = (line, offset) => {
    for (const {path} of line.paths) {
      path.style.transition = 'none'
      path.style.strokeDashoffset = offset(path.getTotalLength())
      path.getBoundingClientRect()
      path.style.transition = ''
    }
  }
  const arrive = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const line = lines.find(item => item.section === entry.target)
      if (!entry.isIntersecting || line.svg.classList.contains('is-drawn')) continue
      if (tall(line)) jump(line, () => 0)
      else if (entry.boundingClientRect.top < 0) jump(line, length => -(length + 2))
      const upward = entry.boundingClientRect.top < 0 && !tall(line)
      const times = timesOf(line)
      line.paths.forEach(({path}, index) => {
        const before = upward ? times.slice(index + 1) : times.slice(0, index)
        path.style.transitionDelay = `${before.reduce((sum, time) => sum + time, 0)}s`
      })
      line.svg.classList.add('is-drawn')
      layout()
    }
  }, {rootMargin: '-8% 0px -8% 0px'})
  // The 情书 deck draws and replays its own line (startPolls).
  const leave = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const line = lines.find(item => item.section === entry.target)
      if (entry.isIntersecting || reducedQuery.matches || line.section.id === 'polls' || tall(line)) continue
      line.svg.classList.remove('is-drawn')
      jump(line, length => length)
    }
    // A neighbouring page rests against the screen edge; that is not being on screen.
  }, {rootMargin: '-3px 0px -3px 0px'})
  for (const line of lines) { arrive.observe(line.section); leave.observe(line.section) }
  followScroll([recap.querySelector('#feedback > .chapter-line')].filter(Boolean))
  storyLines()
}

/**
 * The strand from the cover to the trip map is one canvas. Each of those pages covers and uncovers its own band of it,
 * so it walks on every turn like the chapter lines do.
 */
function storyLines() {
  const canvas = recap.querySelector('.story-thread')
  if (!canvas || reducedQuery.matches || !('IntersectionObserver' in window)) return
  // done: 0 = the band is blank, 1 = fully drawn. upward: it is being drawn from the bottom.
  const pages = [...canvas.parentElement.querySelectorAll(':scope > section')].map(section => ({section, done: 1, upward: false, began: 0}))
  const ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
  let frame = 0
  const part = canvas.parentElement
  // The strand is painted on a stack of screen-sized canvases, so each one is cut to its own share of every gap.
  const paint = () => {
    const gaps = []
    for (const page of pages) {
      if (page.done >= 1) continue
      const box = page.section.getBoundingClientRect()
      // The whole page, also what shows behind the phone's toolbar below innerHeight. The trip map is several
      // screens long; only its first screen is drawn in.
      const height = Math.min(box.height, Math.max(innerHeight, screen.height))
      const drawn = height * page.done
      gaps.push(page.upward ? [box.top, box.top + height - drawn] : [box.top + drawn, box.top + height])
    }
    for (const tile of part.querySelectorAll(':scope > .story-thread')) {
      const box = tile.getBoundingClientRect()
      const points = gaps.map(([from, to]) => [Math.max(0, from - box.top), Math.min(box.height, to - box.top)])
        .filter(([from, to]) => to > from)
        .map(([from, to]) => `100% ${from.toFixed(1)}px, 0 ${from.toFixed(1)}px, 0 ${to.toFixed(1)}px, 100% ${to.toFixed(1)}px`)
      tile.style.clipPath = points.length ? `polygon(0 0, 100% 0, ${points.join(', ')}, 100% 100%, 0 100%)` : ''
    }
  }
  const tick = now => {
    let busy = false
    for (const page of pages) {
      if (!page.began) continue
      const t = Math.min(1, (now - page.began) / 1800)
      page.done = ease(t)
      if (t < 1) busy = true
      else page.began = 0
    }
    paint()
    frame = busy ? requestAnimationFrame(tick) : 0
  }
  const arrive = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const page = pages.find(item => item.section === entry.target)
      if (!entry.isIntersecting || page.done > 0 || page.began) continue
      page.upward = entry.boundingClientRect.top < 0
      page.began = performance.now()
      if (!frame) frame = requestAnimationFrame(tick)
    }
  }, {rootMargin: '-8% 0px -8% 0px'})
  const leave = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const page = pages.find(item => item.section === entry.target)
      if (entry.isIntersecting) continue
      page.done = 0
      page.began = 0
    }
    paint()
  }, {rootMargin: '-3px 0px -3px 0px'})
  for (const page of pages) { arrive.observe(page.section); leave.observe(page.section) }
  addEventListener('resize', () => requestAnimationFrame(paint))
  // The stack is laid out again when the page changes height.
  new MutationObserver(() => requestAnimationFrame(paint)).observe(part, {childList: true})
}

/** Long lines are uncovered down to the bottom of the screen, a beat behind the finger, so the tip is seen walking. */
function followScroll(layers) {
  if (reducedQuery.matches) return
  const edges = new Map()
  let frame = 0
  const tick = () => {
    let moving = false
    for (const layer of layers) {
      const box = layer.getBoundingClientRect()
      if (!box.height) continue
      const target = Math.min(box.height, Math.max(0, innerHeight - box.top))
      let edge = edges.get(layer) ?? target
      // Shrinks at once (that part is off screen); grows gently.
      edge = target < edge || target - edge < 1 ? target : edge + (target - edge) * .055
      if (edge !== target) moving = true
      edges.set(layer, edge)
      layer.style.clipPath = edge >= box.height ? '' : `inset(0 0 ${(box.height - edge).toFixed(1)}px 0)`
    }
    frame = moving ? requestAnimationFrame(tick) : 0
  }
  const run = () => { if (!frame) frame = requestAnimationFrame(tick) }
  addEventListener('scroll', run, {passive: true})
  addEventListener('resize', run)
  run()
}

/** Arrival: elements fade up as they enter, with a short stagger when several arrive together. */
/**
 * One entrance for every page: when a page reaches the middle of the screen its pieces arrive one after another, and it
 * is set up again once it has fully left, so coming back plays it again. Triggering by page (not by element) means
 * nothing low on a page can be left waiting. Only opacity, translate and scale move, and only during the entrance.
 */
function startMotion() {
  if (reducedQuery.matches || !('IntersectionObserver' in window) || !Element.prototype.animate) return
  const groups = [
    ['.travel', '.travel-content > *'], ['.jb-page', ':scope > *'], ['.trip-section', '.trips-heading, .trip-board'],
    ['#improvising', '.ch03-open-inner > *'], ['#two-ways', '.a01-date, .a01-title, .a01-copy'],
    ['#desaru-0330', '.a05-lead, .a05-time, .a05-tail, .a05-place'], ['#trip-bonus', '.a07-body > *'],
    ['#quarrels', '.c07-inner > :not(.c07-peak)'], ['#busy-months', '.c05-header, .c05-cal'], ['#shared-virus', '.a03-body > *'],
    ['#apart', '.c06-inner > *'], ['#blank-pages', '.c06-inner > *'], ['#letter-count', '.a10-body > *'],
    ['#word-cloud', '.a11-body > *'], ['#our-count', '.c14-inner > *'], ['#polls', '.poll-stage > *'],
    ['#feedback', '.fb-form > :first-child > *'], ['#gift', '.gift-layout > *']
  ]
  recap.classList.add('has-motion')
  const pages = groups.map(([selector, inside]) => [recap.querySelector(selector), inside])
  // The questionnaire is one screen per question, so each question is a page of its own.
  for (const step of recap.querySelectorAll('[data-feedback] .fb-step:not(.fb-cover)')) {
    pages.push([step, '.fb-no, .fb-question, .fb-hint, .fb-row, .fb-chip, .poll-other, .fb-message, .fb-terms, .fb-pad, .fb-sign-row, .fb-go'])
  }
  for (const [page, inside] of pages) {
    if (!page) continue
    // Read each time: the reader can add options of their own.
    const find = () => [...page.querySelectorAll(inside)].filter(item => !item.hidden)
    let shown = false
    const arm = () => {
      shown = false
      for (const item of find()) item.classList.add('m-wait')
    }
    const play = () => {
      if (shown) return
      shown = true
      const items = find()
      const gap = items.length > 5 ? 75 : 110
      items.forEach((item, index) => {
        item.classList.remove('m-wait')
        const style = getComputedStyle(item)
        const art = item.matches('img, figure, svg, .a01-map, .a05-scene, .characters, .c05-cal, .cal, .c07-chart, .a07-gauge')
        const figure = item.matches('.travel-primary, .travel-secondary, .a07-percent, .c07-total, .c14-count, .a10-ratio, .a05-time, .jb-days')
        const from = {opacity: 0, offset: 0}
        // Pieces placed with translate or scale keep their place; they only fade in.
        if (style.translate === 'none') from.translate = figure ? '0 20px' : art ? '0 28px' : '0 36px'
        if (style.scale === 'none' && (art || figure)) from.scale = figure ? '.8' : '.9'
        item.animate([from], {
          duration: figure || art ? 1100 : 900,
          delay: 80 + index * gap,
          easing: figure || art ? 'cubic-bezier(.22, 1.18, .36, 1)' : 'cubic-bezier(.16, 1, .3, 1)',
          fill: 'backwards'
        })
      })
    }
    arm()
    new IntersectionObserver(([entry]) => { if (entry.isIntersecting) play() }, {rootMargin: '-30% 0px -30% 0px'}).observe(page)
    new IntersectionObserver(([entry]) => { if (!entry.isIntersecting && shown) arm() }, {rootMargin: '-3px 0px -3px 0px'}).observe(page)
  }
}

function startReveals() {
  const targets = [...recap.querySelectorAll('[data-reveal], [data-pop]')]
  if (reducedQuery.matches || !('IntersectionObserver' in window)) {
    for (const target of targets) target.classList.add('is-in')
    return
  }
  const observer = new IntersectionObserver(entries => {
    const arriving = entries.filter(entry => entry.isIntersecting)
    arriving.forEach((entry, index) => {
      const target = entry.target
      if ('pop' in target.dataset) target.style.setProperty('--pop', target.dataset.pop)
      else target.style.setProperty('--reveal-delay', `${Math.min(index, 5) * .09}s`)
      target.classList.add('is-in')
      observer.unobserve(target)
    })
  }, {threshold: .2, rootMargin: '0px 0px -6% 0px'})
  for (const target of targets) observer.observe(target)
}

/** Numbers count up the first time they scroll into view. */
function startCounters() {
  const counters = [...recap.querySelectorAll('[data-count]:not(.c07-month)')]
  const nodeOf = element => element.querySelector('[aria-hidden]') ?? element
  const suffixOf = node => node.textContent.replace(/[\d.]+/, '')
  if (reducedQuery.matches) return
  for (const counter of counters) {
    const node = nodeOf(counter)
    node.dataset.suffix = suffixOf(node)
    node.textContent = '0' + node.dataset.suffix
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      observer.unobserve(entry.target)
      if (entry.target.closest('[data-quarrels]')) continue
      countUp(entry.target)
    }
  }, {threshold: .6})
  for (const counter of counters) observer.observe(counter)
}

function countUp(counter, duration = 1300) {
  const node = counter.querySelector('[aria-hidden]') ?? counter
  const target = Number(counter.dataset.count)
  const suffix = node.dataset.suffix ?? ''
  const start = performance.now()
  const frame = now => {
    const progress = clamp01((now - start) / duration)
    node.textContent = Math.round(target * easeOutCubic(progress)) + suffix
    if (progress < 1) requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

/** A01: the plane and the bus leave JB together-ish and both arrive at KL; the close-ups fade in as each one gets going. */
function startTwoWays() {
  const section = recap.querySelector('[data-two-ways]')
  if (!section) return
  const stage = section.querySelector('.a01-stage')
  const replay = section.querySelector('.replay')
  const journeys = [
    {mode: 'plane', delay: 0, duration: 2350},
    {mode: 'bus', delay: 660, duration: 3650}
  ].map(journey => ({
    ...journey,
    path: section.querySelector(`[data-route="${journey.mode}"]`),
    icon: section.querySelector(`.a01-vehicle--${journey.mode}`),
    closeup: section.querySelector(`.a01-closeup--${journey.mode}`)
  }))
  const total = Math.max(...journeys.map(journey => journey.delay + journey.duration)) + 300
  let frame = 0

  // Slow at the gate and at the arrival, cruising in between.
  function eased(time) {
    const accelerate = .24
    const decelerate = .30
    const span = 1 - (accelerate + decelerate) / 2
    const ramp = (t, length) => { const phase = t / length; return length * phase ** 3 * (1 - phase / 2) }
    if (time < accelerate) return ramp(time, accelerate) / span
    if (time > 1 - decelerate) return 1 - ramp(1 - time, decelerate) / span
    return (time - accelerate / 2) / span
  }
  function place({path, icon, mode}, progress, opacity, elapsed) {
    const length = path.getTotalLength()
    const along = length * progress
    const point = path.getPointAtLength(along)
    const before = path.getPointAtLength(Math.max(0, along - length * .01))
    const after = path.getPointAtLength(Math.min(length, along + length * .01))
    const dx = after.x - before.x
    const dy = after.y - before.y
    icon.style.left = `${point.x / 3.9}%`
    icon.style.top = `${point.y / 8.44}%`
    icon.style.opacity = opacity
    if (mode === 'plane') {
      icon.style.rotate = `${Math.atan2(dy, dx) * 180 / Math.PI + 90}deg`
    } else {
      const facing = dx < 0 ? -1 : 1
      const tilt = Math.atan2(dy * facing, Math.abs(dx)) * 180 / Math.PI
      icon.style.rotate = `${tilt}deg`
      icon.style.transform = `translateY(${Math.sin(elapsed / 42) * .85 * opacity}px) scaleX(${facing})`
    }
  }
  function rest() {
    for (const journey of journeys) {
      for (const property of ['left', 'top', 'opacity', 'rotate', 'transform']) journey.icon.style.removeProperty(property)
    }
  }
  function play() {
    cancelAnimationFrame(frame)
    rest()
    for (const journey of journeys) journey.closeup.classList.remove('is-revealed')
    if (reducedQuery.matches) {
      for (const journey of journeys) journey.closeup.classList.add('is-revealed')
      return
    }
    const start = performance.now()
    const advance = now => {
      const elapsed = now - start
      for (const journey of journeys) {
        const t = clamp01((elapsed - journey.delay) / journey.duration)
        const progress = eased(t)
        place(journey, progress, Math.min(1, t / .12, (1 - t) / .16), elapsed)
        if (progress > .14) journey.closeup.classList.add('is-revealed')
      }
      if (elapsed < total) frame = requestAnimationFrame(advance)
      else rest()
    }
    frame = requestAnimationFrame(advance)
  }
  replay.addEventListener('click', play)
  if (reducedQuery.matches) { play(); replay.hidden = true; return }
  replayEachVisit(stage, .45, section, play, () => {
    cancelAnimationFrame(frame)
    rest()
    for (const journey of journeys) journey.closeup.classList.remove('is-revealed')
  })
}

/** Plays when `part` comes into view, and again on every later visit: `page` leaving the screen sets it back. */
function replayEachVisit(part, threshold, page, play, reset) {
  let played = false
  new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting || played) return
    played = true
    play()
  }, {threshold}).observe(part)
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting || !played) return
    played = false
    reset()
  }, {rootMargin: '-3px 0px -3px 0px'}).observe(page)
}

/** A05: the clock runs up to 03:30, then the motorbike rolls in under the moon. */
function startDesaru() {
  const section = recap.querySelector('[data-desaru]')
  if (!section) return
  const clock = section.querySelector('[data-clock]')
  const scene = section.querySelector('[data-scene]')
  const replay = section.querySelector('.replay')
  const [hours, minutes] = clock.dataset.clock.split(':').map(Number)
  const target = hours * 60 + minutes
  const format = value => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
  let run = 0
  async function play() {
    const mine = ++run
    scene.classList.remove('is-driving')
    if (reducedQuery.matches) { clock.textContent = clock.dataset.clock; scene.classList.add('is-driving'); return }
    clock.textContent = '00:00'
    await wait(500)
    const start = performance.now()
    await new Promise(resolve => {
      const frame = now => {
        if (mine !== run) return resolve()
        const progress = clamp01((now - start) / 1700)
        clock.textContent = format(Math.round(target * easeOutCubic(progress)))
        progress < 1 ? requestAnimationFrame(frame) : resolve()
      }
      requestAnimationFrame(frame)
    })
    if (mine !== run) return
    clock.textContent = clock.dataset.clock
    await wait(250)
    if (mine === run) scene.classList.add('is-driving')
  }
  replay.addEventListener('click', play)
  if (reducedQuery.matches) { scene.classList.add('is-driving'); replay.hidden = true; return }
  clock.textContent = '00:00'
  replayEachVisit(section.querySelector('.a05-heading'), .5, section, play, () => {
    run++
    scene.classList.remove('is-driving')
    clock.textContent = '00:00'
  })
}

/** The two calendars: dates paint in, a tap reads one day, and the writing view can lay the meeting dates over it. */
function startCalendars() {
  const sections = [...recap.querySelectorAll('[data-calendar]')]
  for (const section of sections) {
    const cells = [...section.querySelectorAll('.cal-day[data-date]')]
    cells.forEach((cell, index) => { cell.style.transitionDelay = `${Math.min(index, 365) * 3}ms` })
    const paintIn = () => {
      for (const cell of cells) cell.classList.add('is-painted')
      setTimeout(() => { for (const cell of cells) cell.style.transitionDelay = '0ms' }, 1600)
    }
    if (reducedQuery.matches) paintIn()
    else {
      const observer = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return
        observer.disconnect()
        paintIn()
      }, {threshold: .25})
      observer.observe(section.querySelector('.cal'))
    }
    const controls = section.querySelector('.c13-controls')
    if (controls) {
      const buttons = [...controls.querySelectorAll('[data-view]')]
      const sync = () => {
        for (const button of buttons) {
          const on = button.dataset.view === 'author' ? section.classList.contains('show-author')
            : button.dataset.view === 'meeting' ? section.classList.contains('show-meeting')
              : !section.classList.contains('show-meeting')
          button.classList.toggle('is-on', on)
          button.setAttribute('aria-pressed', String(on))
        }
      }
      controls.addEventListener('click', event => {
        const button = event.target.closest('[data-view]')
        if (!button) return
        if (button.dataset.view === 'author') section.classList.toggle('show-author')
        else section.classList.toggle('show-meeting', button.dataset.view === 'meeting')
        sync()
      })
    }
  }
}

/** C07: the total counts up, the columns rise in turn, then August lights up and the answer arrives. */
function startQuarrels() {
  const section = recap.querySelector('[data-quarrels]')
  if (!section) return
  const months = [...section.querySelectorAll('.c07-month')]
  const peak = section.querySelector('[data-peak]')
  const peakMonth = section.querySelector('.c07-month.is-peak')
  const total = section.querySelector('.c07-total [data-count]')
  async function play() {
    if (reducedQuery.matches) {
      for (const month of months) month.classList.add('is-grown')
      peakMonth?.classList.add('is-lit')
      peak.classList.add('is-in')
      return
    }
    countUp(total, 1100)
    await wait(900)
    for (const month of months) {
      month.classList.add('is-grown')
      await wait(95)
    }
    await wait(900)
    // August takes the stage: the other months step back, its column lifts, and then the page carries the reader down.
    await settle()
    // August turns orange and the page starts down in the same frame.
    peakMonth?.classList.add('is-lit')
    section.classList.add('is-focus')
    glide()
    // Coming back to this page later carries the reader down again; the columns stay as they are.
    let left = false
    new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) { left = true; return }
      if (!left || entry.intersectionRatio < .5) return
      left = false
      await settle()
      glide()
    }, {threshold: [0, .5]}).observe(section.querySelector('.c07-chart'))
  }
  // A swipe may still be settling when August turns, so wait for the page to come to rest before moving it.
  async function settle() {
    let last = scrollY
    for (let still = 0, waited = 0; still < 2 && waited < 80; waited++) {
      await wait(60)
      still = !touching && Math.abs(scrollY - last) < 2 ? still + 1 : 0
      last = scrollY
    }
  }
  let touching = false
  addEventListener('touchstart', () => { touching = true }, {passive: true})
  for (const type of ['touchend', 'touchcancel']) addEventListener(type, () => { touching = false }, {passive: true})
  function glide() {
    const from = scrollY
    const here = section.getBoundingClientRect()
    const answer = peak.getBoundingClientRect()
    // Come to rest with the split sentence just under the status bar, so nothing is left cut in half at the top, and always far
    // enough to show the whole answer. Never past the end of this page.
    const rest = section.querySelector('.c07-split').getBoundingClientRect().top - here.width * .02
    const by = Math.min(Math.max(rest, answer.bottom + 40 - innerHeight), here.bottom - innerHeight)
    // Carry anyone who is on this page and cannot yet see the whole answer; anyone who has moved on is left alone.
    const onPage = here.top < innerHeight * .45 && here.bottom > innerHeight * .6
    if (by <= 0 || touching || !onPage) { peak.classList.add('is-in'); return }
    const root = document.documentElement
    root.style.scrollSnapType = 'none'
    let frame = 0
    const stop = () => {
      cancelAnimationFrame(frame)
      root.style.scrollSnapType = ''
      for (const type of ['touchstart', 'wheel', 'keydown']) removeEventListener(type, stop)
      peak.classList.add('is-in')
    }
    for (const type of ['touchstart', 'wheel', 'keydown']) addEventListener(type, stop, {passive: true})
    const start = performance.now()
    const step = time => {
      const part = Math.min(1, (time - start) / 1500)
      const eased = part < .5 ? 4 * part ** 3 : 1 - (-2 * part + 2) ** 3 / 2
      scrollTo({top: from + by * eased, behavior: 'instant'})
      if (part > .55) peak.classList.add('is-in')
      if (part < 1) frame = requestAnimationFrame(step)
      else stop()
    }
    frame = requestAnimationFrame(step)
  }
  const chart = section.querySelector('.c07-chart')
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return
    observer.disconnect()
    play()
  }, {threshold: reducedQuery.matches ? 0 : .5})
  observer.observe(reducedQuery.matches ? chart : section.querySelector('.c07-total'))
}

/**
 * The trip map. The map stays pinned while the four trips scroll past; whichever trip crosses the middle of the screen
 * becomes the target stop. A small plane eases along the route toward it, pins drop as it arrives, and the board
 * below flips to that trip's month and place. Time-based easing, so it never jitters with the scroll position.
 */
function startTrips() {
  const stage = recap.querySelector('.trip-stage')
  const map = stage?.querySelector('.trip-map svg')
  if (!map) return
  const items = [...stage.querySelectorAll('.trip-start, .trip')]
  const board = stage.querySelector('.trip-board')
  const routes = [...map.querySelectorAll('.route-plan')]
  const solids = [...map.querySelectorAll('.route-solid')]
  const pins = [...map.querySelectorAll('.pin')]
  const plane = map.querySelector('.plane')
  const reduced = reducedQuery.matches
  // Which stop the plane flies to for each trip; the last trip carries on from Taiwan to Hong Kong and Shenzhen.
  const targets = [0, 1, 2, 3, 5]
  const lengths = routes.map(route => route.getTotalLength())
  const pinsOfTrip = [[0], [1], [2], [3], [4, 5]]
  let position = 0
  let target = 0
  let frame = 0

  const render = () => {
    solids.forEach((solid, index) => {
      solid.style.strokeDashoffset = 1 - Math.min(1, Math.max(0, position - index))
      // A round cap would leave a dot at the start of a road that has not been travelled yet.
      solid.style.visibility = position > index + .002 ? 'visible' : 'hidden'
    })
    // The chosen stop's drawing stands up with the board, without waiting for the plane to get there.
    pins.forEach((pin, index) => pin.classList.toggle('is-on', position >= index - .02 || pin.classList.contains('is-active')))
    const index = Math.min(routes.length - 1, Math.floor(position))
    const along = lengths[index] * (position - index)
    const here = routes[index].getPointAtLength(Math.min(lengths[index], along))
    const ahead = routes[index].getPointAtLength(Math.min(lengths[index], along + 2))
    const behind = routes[index].getPointAtLength(Math.max(0, along - 2))
    const angle = lengths[index] < 1 ? 0 : Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * 180 / Math.PI + 90
    plane.setAttribute('transform', `translate(${here.x} ${here.y}) rotate(${angle})`)
  }
  const tick = () => {
    const gap = target - position
    let step = gap * .06
    if (Math.abs(step) < .006) step = Math.sign(gap) * .006
    position = Math.abs(gap) <= Math.abs(step) ? target : position + step
    render()
    frame = position === target ? 0 : requestAnimationFrame(tick)
  }
  const fly = to => {
    target = to
    if (reduced) { position = target; render(); return }
    if (!frame) frame = requestAnimationFrame(tick)
  }

  // The board: tiles shuffle through characters, then settle on the month and place of the trip.
  const pool = [...new Set(items.flatMap(item => [...item.dataset.month, ...item.dataset.place]))]
  const writeRow = (row, text, shuffled) => {
    const characters = [...text]
    row.replaceChildren(...characters.map(() => document.createElement('i')))
    row.querySelectorAll('i').forEach((tile, index) => {
      tile.className = 'flap-tile'
      if (reduced || !shuffled) { tile.textContent = characters[index]; return }
      const finish = performance.now() + 320 + index * 80
      const shuffle = () => {
        if (performance.now() >= finish) {
          tile.textContent = characters[index]
          tile.classList.add('is-flipping')
          tile.addEventListener('animationend', () => tile.classList.remove('is-flipping'), {once: true})
          return
        }
        tile.textContent = pool[Math.floor(Math.random() * pool.length)]
        setTimeout(shuffle, 60)
      }
      shuffle()
    })
  }
  let current = -1
  let seen = false
  const select = (index, shuffled = true) => {
    if (index === current || index < 0) return
    current = index
    const item = items[index]
    board.dataset.color = item.dataset.color
    writeRow(board.querySelector('.flap--month'), item.dataset.month, shuffled)
    writeRow(board.querySelector('.flap--place'), item.dataset.place, shuffled)
    pins.forEach((pin, number) => pin.classList.toggle('is-active', pinsOfTrip[index].includes(number)))
    if (seen) { render(); fly(targets[index]) }
  }

  select(0, false)
  render()
  // Nothing moves until the map is on screen; then home appears. The rest wait for the scroll.
  new IntersectionObserver((entries, observer) => {
    if (!entries.some(entry => entry.isIntersecting)) return
    observer.disconnect()
    stage.classList.add('is-seen')
    seen = true
  }, {threshold: .35}).observe(stage.querySelector('.trip-map'))
  const watcher = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) select(items.indexOf(entry.target))
  }, {rootMargin: '-50% 0px -50% 0px'})
  for (const item of items) watcher.observe(item)
}

/**
 * 05: a calendar of the busy stretch. The coloured days pop in one after another; tapping one lifts it into a card with
 * its date, what happened and its photo places, and ‹ › (or a swipe) walk through the events in order.
 */
function startBusy() {
  const section = recap.querySelector('[data-busy]')
  if (!section) return
  const grid = section.querySelector('.c05-grid')
  const cells = [...section.querySelectorAll('.c05-day.is-event')]
  const items = [...section.querySelectorAll('.c05-item')]
  const total = items.length
  cells.forEach((cell, number) => cell.style.setProperty('--d', `${number * 90}ms`))
  new IntersectionObserver((entries, observer) => {
    if (!entries.some(entry => entry.isIntersecting)) return
    grid.classList.add('is-in')
    // The stagger is for the entrance only; left in place it makes a tapped day react late.
    setTimeout(() => { for (const cell of cells) cell.style.setProperty('--d', '0s') }, cells.length * 90 + 700)
    observer.disconnect()
  }, {threshold: .3}).observe(grid)

  const make = (tag, className, text) => { const element = document.createElement(tag); element.className = className; if (text) element.textContent = text; return element }
  const wait = animation => animation.finished.catch(() => {})
  const tone = item => item.className.match(/c05-tone-\d/)[0]
  // The card sits on the page itself, not inside the column: the column contains its own layout, so a fixed card in it would not stay on screen.
  const reader = make('div', 'c05-reader')
  reader.hidden = true
  reader.setAttribute('role', 'dialog')
  reader.setAttribute('aria-modal', 'true')
  reader.setAttribute('aria-label', section.querySelector('.c05-header h2').textContent)
  const scrim = make('div', 'c05-scrim')
  const sheet = make('div', 'c05-sheet')
  const count = make('span', 'c05-count')
  const close = make('button', 'c05-close', '×')
  close.type = 'button'
  close.setAttribute('aria-label', '关闭')
  const bar = make('div', 'c05-bar')
  bar.append(count, close)
  const date = make('p', 'c05-date')
  const label = make('p', 'c05-label')
  const body = make('div', 'c05-body')
  const pager = make('div', 'c05-pager')
  const previous = make('button', 'c05-step', '‹')
  const next = make('button', 'c05-step', '›')
  previous.type = next.type = 'button'
  previous.setAttribute('aria-label', '上一个')
  next.setAttribute('aria-label', '下一个')
  pager.append(previous, next)
  sheet.append(bar, body)
  reader.append(scrim, sheet, pager)
  document.body.append(reader)

  let open = -1
  let moving = false
  // A story card: tap to go on, tap the left edge to go back. Clips play once each, over their photo.
  let beat = 0
  // Silent until the speaker is pressed; the choice then holds for every card until the page is reloaded.
  let sound = false
  // The phone can refuse one clip its sound. That clip plays silently and the choice stays as it was.
  let blocked = false
  const speakers = () => {
    for (const button of body.querySelectorAll('.c05-sound')) {
      button.classList.toggle('is-on', sound && !blocked)
      button.setAttribute('aria-pressed', String(sound && !blocked))
    }
  }
  const showBeat = number => {
    const beats = [...body.querySelectorAll('.c05-beat')]
    if (!beats.length) return
    beat = Math.max(0, Math.min(beats.length - 1, number))
    beats.forEach((element, index) => {
      element.classList.toggle('is-on', index === beat)
      for (const video of element.querySelectorAll('video')) { video.pause(); video.classList.remove('is-on') }
    })
    body.querySelectorAll('.c05-ticks i').forEach((tick, index) => tick.classList.toggle('is-on', index <= beat))
    // A day with two things in it names each beat for what its picture shows.
    if (beats[beat].dataset.title) label.textContent = beats[beat].dataset.title
    if (reducedQuery.matches) return
    const videos = [...beats[beat].querySelectorAll('video')]
    // A clip with its own opening still leads the beat, and the photo is what it comes to rest on.
    const leads = Boolean(videos[0]?.poster)
    if (leads) videos[0].classList.add('is-on')
    const play = index => {
      const video = videos[index]
      if (!video || !beats[beat].contains(video) || !beats[beat].classList.contains('is-on')) return
      if (!video.src) video.src = video.dataset.src
      video.muted = !sound
      blocked = false
      speakers()
      if (sound) for (const audio of document.querySelectorAll('audio')) audio.pause()
      video.currentTime = 0
      video.onplaying = () => {
        videos.forEach(other => other.classList.toggle('is-on', other === video))
      }
      video.onended = () => {
        // The last clip of a single moment settles back to its photo; a chain goes on to the next.
        if (index + 1 < videos.length) play(index + 1)
        else if (videos.length === 1) video.classList.remove('is-on')
      }
      video.play().catch(() => {
        // The phone refused to start it with sound: play it silently instead.
        if (!sound) return
        blocked = true
        speakers()
        video.muted = true
        video.play().catch(() => {})
      })
    }
    // The photo is seen first, then it comes alive. With sound on it must start inside the tap, or the phone blocks it.
    const started = beat
    if (sound) play(0)
    else setTimeout(() => { if (beat === started) play(0) }, leads ? 560 : videos.length > 1 ? 1400 : 700)
  }
  const fill = (number, fromEnd = false, prepared) => {
    const item = items[number]
    sheet.className = `c05-sheet ${tone(item)}`
    count.textContent = `${number + 1} / ${total}`
    date.textContent = item.querySelector('time').textContent
    label.textContent = item.querySelector('p').textContent
    label.hidden = !label.textContent
    body.replaceChildren(date, label, prepared || item.querySelector('.c05-photos').cloneNode(true))
    const photos = body.querySelector('.c05-photos.is-story')
    if (photos) {
      const ticks = make('div', 'c05-ticks')
      ticks.append(...[...photos.querySelectorAll('.c05-beat')].map(() => make('i', '')))
      // One moment needs no progress ticks.
      if (ticks.children.length > 1) photos.prepend(ticks)
      if (!reducedQuery.matches) {
        for (const media of photos.querySelectorAll('.c05-media')) {
          if (!media.querySelector('video')) continue
          const button = make('button', 'c05-sound')
          button.type = 'button'
          button.setAttribute('aria-label', '声音')
          button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path class="c05-wave" d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/><path class="c05-cross" d="M16.5 9.5l5 5m0-5l-5 5"/></svg>'
          button.addEventListener('click', event => {
            event.stopPropagation()
            // A refused clip still counts as sound on, so this press asks for it again.
            if (blocked) blocked = false
            else sound = !sound
            speakers()
            if (sound) for (const audio of document.querySelectorAll('audio')) audio.pause()
            showBeat(beat)
          })
          media.append(button)
        }
        speakers()
      }
      photos.addEventListener('click', event => {
        const box = photos.getBoundingClientRect()
        showBeat(beat + (event.clientX - box.left < box.width * .3 ? -1 : 1))
      })
      showBeat(fromEnd ? Infinity : 0)
    }
  }
  const place = () => {
    const box = recap.getBoundingClientRect()
    reader.style.setProperty('--x', `${Math.round(box.left)}px`)
    reader.style.setProperty('--w', `${Math.round(box.width)}px`)
  }
  const from = (start, end) => `translate(${start.left - end.left}px, ${start.top - end.top}px) scale(${start.width / end.width}, ${start.height / end.height})`
  const grow = {duration: 500, easing: 'cubic-bezier(.32, .72, 0, 1)'}
  // Photos are decoded before the card starts to move, so nothing has to be done half way through.
  const ready = root => Promise.race([
    Promise.all([...root.querySelectorAll('img')].map(image => { image.loading = 'eager'; return image.decode().catch(() => {}) })),
    new Promise(resolve => setTimeout(resolve, 350))
  ])

  // The card comes out of its day on the calendar and goes back into it.
  const expand = async number => {
    const cell = cells[number]
    const start = cell.getBoundingClientRect()
    const end = sheet.getBoundingClientRect()
    cell.classList.add('is-lifted')
    scrim.animate([{opacity: 0}, {opacity: 1}], {duration: 300, fill: 'backwards'})
    pager.animate([{opacity: 0}, {opacity: 0, offset: .5}, {opacity: 1}], {duration: grow.duration, fill: 'backwards'})
    body.animate([{opacity: 0}, {opacity: 0, offset: .55}, {opacity: 1}], {duration: grow.duration, fill: 'backwards'})
    await wait(sheet.animate([{transformOrigin: '0 0', transform: from(start, end)}, {transformOrigin: '0 0', transform: 'none'}], {...grow, fill: 'backwards'}))
  }
  // Leaves its last frames in place; the caller cancels them once the card is out of sight.
  const collapse = async () => {
    for (const video of body.querySelectorAll('video')) video.pause()
    const cell = cells[open]
    // A card let go mid-drag folds away from where the finger left it.
    const held = sheet.style.transform || 'none'
    sheet.style.transform = ''
    sheet.style.transition = ''
    const start = sheet.getBoundingClientRect()
    const end = cell.getBoundingClientRect()
    const visible = end.bottom > 0 && end.top < innerHeight
    body.animate([{opacity: 1}, {opacity: 0}], {duration: 160, fill: 'forwards'})
    pager.animate([{opacity: 1}, {opacity: 0}], {duration: 200, fill: 'forwards'})
    scrim.animate([{opacity: 1}, {opacity: 0}], {duration: 340, delay: 120, fill: 'forwards'})
    const frames = visible
      ? [{transformOrigin: '0 0', transform: held}, {transformOrigin: '0 0', transform: from(end, start)}]
      : [{transform: held, opacity: 1}, {transform: 'translateY(6vh)', opacity: 0}]
    await wait(sheet.animate(frames, {...grow, fill: 'forwards'}))
  }
  const rest = () => { for (const animation of reader.getAnimations({subtree: true})) animation.cancel() }

  const openAt = async number => {
    if (open >= 0 || moving) return
    moving = true
    open = number
    place()
    fill(number)
    reader.hidden = false
    // Not visibility: the beat that is on declares itself visible and would show through.
    reader.style.opacity = '0'
    document.documentElement.classList.add('c05-locked')
    await ready(body)
    reader.style.opacity = ''
    await expand(number)
    close.focus({preventScroll: true})
    moving = false
  }
  const shut = async () => {
    if (open < 0 || moving) return
    moving = true
    const cell = cells[open]
    await collapse()
    reader.hidden = true
    rest()
    cell.classList.remove('is-lifted')
    document.documentElement.classList.remove('c05-locked')
    cell.focus({preventScroll: true})
    open = -1
    moving = false
  }
  // Arrows, swipes and arrow keys go through the day first. Another day means folding this card back into
  // the calendar, showing the whole calendar for a moment, then unfolding the next day out of its own square.
  const turn = async by => {
    if (open < 0 || moving) return
    const beats = body.querySelectorAll('.c05-beat').length
    if (beats && beat + by >= 0 && beat + by < beats) { showBeat(beat + by); return }
    moving = true
    const target = (open + by + total) % total
    const next = items[target].querySelector('.c05-photos').cloneNode(true)
    // The next card arrives about a second after the tap, too late for the phone to allow sound.
    // Starting its clips here, while the tap still counts, keeps them allowed.
    if (sound) for (const video of next.querySelectorAll('video')) {
      video.src = video.dataset.src
      video.play().catch(() => {})
      video.pause()
    }
    const decoded = ready(next)
    await collapse()
    cells[open].classList.remove('is-lifted')
    sheet.style.opacity = '0'
    await Promise.all([decoded, new Promise(resolve => setTimeout(resolve, 140))])
    open = target
    rest()
    sheet.style.opacity = ''
    // Coming back into a day lands on its last beat.
    fill(target, by < 0, next)
    await expand(target)
    moving = false
  }

  cells.forEach((cell, number) => cell.addEventListener('click', () => openAt(number)))
  close.addEventListener('click', shut)
  scrim.addEventListener('click', shut)
  previous.addEventListener('click', () => turn(-1))
  next.addEventListener('click', () => turn(1))
  addEventListener('keydown', event => {
    if (open < 0) return
    if (event.key === 'Escape') shut()
    else if (event.key === 'ArrowLeft') turn(-1)
    else if (event.key === 'ArrowRight') turn(1)
  })
  // Sideways turns to another day; up or down puts the card away. The card follows the finger while it decides.
  let down = null
  const settle = () => {
    sheet.style.transition = 'transform .35s cubic-bezier(.32, .72, 0, 1)'
    sheet.style.transform = ''
  }
  sheet.addEventListener('pointerdown', event => { down = moving ? null : {x: event.clientX, y: event.clientY} })
  sheet.addEventListener('pointermove', event => {
    if (!down) return
    const dx = event.clientX - down.x
    const dy = event.clientY - down.y
    if (Math.abs(dy) < 8 || Math.abs(dy) < Math.abs(dx)) return
    sheet.style.transition = 'none'
    sheet.style.transform = `translateY(${(dy * .6).toFixed(1)}px)`
  })
  sheet.addEventListener('pointerup', event => {
    if (!down) return
    const dx = event.clientX - down.x
    const dy = event.clientY - down.y
    down = null
    if (Math.abs(dy) > 70 && Math.abs(dy) > Math.abs(dx) * 1.3) { shut(); return }
    settle()
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) turn(dx < 0 ? 1 : -1)
  })
  sheet.addEventListener('pointercancel', () => { down = null; settle() })
  addEventListener('resize', () => { if (open >= 0) place() })
}

/**
 * 情书评选: a swipeable deck of whole letters; ticks are kept on this phone (localStorage) and travel with the feedback form.
 */
function startPolls() {
  const section = recap.querySelector('[data-polls]')
  if (!section) return
  const form = section.querySelector('.poll-form')
  const question = form.querySelector('.poll-q')
  const track = section.querySelector('.poll-body')
  const book = form.querySelector('.poll-book')
  const sources = [...form.querySelectorAll('.poll-fallback .poll-card')]
  const boxes = [...form.querySelectorAll('.poll-fallback input[type="checkbox"]')]
  const index = form.querySelector('.poll-index')
  const count = form.querySelector('.poll-count')
  const picked = () => boxes.filter(box => box.checked).map(box => box.value)
  // Nothing after this page exists until she has picked at least one letter, so there is nowhere further to scroll.
  const gateLine = form.querySelector('.poll-gate')
  function gate() {
    const locked = !boxes.some(box => box.checked)
    gateLine.textContent = locked ? '选出你最喜欢的情书嘛' : '选好啦，可以继续往下滑'
    if (recap.classList.contains('is-locked') === locked) return
    recap.classList.toggle('is-locked', locked)
    // The pages that were hidden measure themselves again.
    if (!locked) requestAnimationFrame(() => dispatchEvent(new Event('resize')))
  }
  // A swipe up while locked gives the line under the deck a shake, so it does not just feel stuck.
  let from = null
  section.addEventListener('touchstart', event => { from = event.touches[0] }, {passive: true})
  section.addEventListener('touchend', event => {
    const to = event.changedTouches[0]
    if (!recap.classList.contains('is-locked') || !from || reducedQuery.matches) return
    const up = from.clientY - to.clientY
    if (up > 50 && up > Math.abs(from.clientX - to.clientX) * 1.5 && !form.classList.contains('has-open')) {
      gateLine.animate({translate: ['0', '-9px', '8px', '-6px', '4px', '0']}, {duration: 480})
    }
  }, {passive: true})
  const before = readStore(pollKey).answers?.[question.dataset.q] ?? []
  for (const box of boxes) box.checked = before.includes(box.value)
  gate()
  const make = (tag, className) => { const element = document.createElement(tag); if (className) element.className = className; return element }
  const wait = animation => animation.finished.catch(() => {})
  const total = sources.length

  const letters = sources.map(source => ({
    date: source.querySelector('time').textContent,
    quote: source.dataset.quote,
    special: Boolean(source.querySelector('header small')),
    paragraphs: [...source.querySelectorAll('.poll-letter p')].map(paragraph => paragraph.textContent)
  }))
  const dateLine = letter => {
    const date = make('span')
    date.textContent = letter.date
    if (letter.special) { const tag = make('small'); tag.textContent = '特别返场'; date.append(tag) }
    return date
  }
  const world = make('div', 'poll-world')
  book.append(world)
  const cards = letters.map((letter, number) => {
    const card = make('div', 'poll-card')
    card.setAttribute('role', 'button')
    card.tabIndex = 0
    card.setAttribute('aria-label', `打开 ${letter.date} 的情书`)
    const strip = make('div', 'poll-strip')
    const mark = make('span', 'poll-mark')
    mark.textContent = '♥'
    strip.append(dateLine(letter), mark)
    const big = make('span', 'poll-num')
    big.textContent = String(number + 1).padStart(2, '0')
    big.setAttribute('aria-hidden', 'true')
    const face = make('div', 'poll-face')
    // One line of the letter, in quotation marks, as a taste of what is inside.
    const quote = make('blockquote', 'poll-quote')
    const words = make('p')
    words.textContent = letter.quote
    quote.append(words)
    face.append(strip, big, quote)
    card.append(face)
    world.append(card)
    return card
  })

  // The fan. Cards sit on an arc round a point far below them; `pos` is the card in the middle, as a fraction while
  // it moves. It goes round, so there is always a full hand on both sides.
  let pos = 0
  let target = 0
  let speed = 0
  let spread = 1
  let frame = 0
  let last = 0
  let held = null
  let cardWidth = 0
  let cardHeight = 0
  let cardTop = 0
  let farTop = 0
  const step = 12
  const mod = n => ((n % total) + total) % total
  const current = () => mod(Math.round(pos))
  const positionOf = number => { let p = mod(number - pos); if (p >= total / 2) p -= total; return p }
  const pose = p => {
    const near = Math.max(0, 1 - Math.abs(p))
    return {angle: p * step * spread, lift: near * cardHeight * .09, scale: 1 + near * .06, alpha: Math.max(0, Math.min(1, (total / 2 - Math.abs(p)) / .8))}
  }
  const transformOf = ({angle, lift, scale}) => `rotate(${angle.toFixed(3)}deg) translateY(${(-lift).toFixed(2)}px) scale(${scale.toFixed(4)})`
  let front = -1
  const place = () => {
    cards.forEach((card, number) => {
      if (card === held) return
      const p = positionOf(number)
      const look = pose(p)
      card.style.transform = transformOf(look)
      card.style.opacity = look.alpha.toFixed(3)
      card.style.visibility = look.alpha < .02 ? 'hidden' : ''
      // Stacked by place in the hand, not by live distance: two cards the same way out would otherwise trade places
      // over and over while the spring settles. At equal rank the right-hand card is always the upper one.
      let rank = mod(number - current())
      if (rank >= total / 2) rank -= total
      card.style.zIndex = String(500 - Math.abs(rank) * 10 + (rank > 0 ? 1 : 0))
      card.tabIndex = open < 0 && Math.abs(p) < .5 ? 0 : -1
    })
    if (front !== current()) { front = current(); refresh() }
  }
  // A spring carries the fan to its card, starting at whatever speed the finger left it with.
  const tick = now => {
    const dt = Math.min(.032, last ? (now - last) / 1000 : .016)
    last = now
    for (let part = 0; part < 4; part++) {
      speed += (-150 * (pos - target) - 21 * speed) * dt / 4
      pos += speed * dt / 4
    }
    spread += (1 - spread) * Math.min(1, dt * 7)
    const still = Math.abs(pos - target) < .001 && Math.abs(speed) < .01 && 1 - spread < .002
    if (still) { pos = target; speed = 0; spread = 1 }
    place()
    frame = still ? 0 : requestAnimationFrame(tick)
  }
  const run = () => { if (!frame) { last = 0; frame = requestAnimationFrame(tick) } }
  const stop = () => { cancelAnimationFrame(frame); frame = 0; speed = 0; spread = 1 }
  const go = to => {
    target = to
    if (reducedQuery.matches) { stop(); pos = to; place(); return }
    run()
  }
  // Card size: as wide as reads well, but never taller than the room under the title.
  const size = () => {
    const room = book.clientHeight
    cardWidth = Math.min(section.clientWidth * .66, room / 1.66)
    cardHeight = cardWidth * 1.45
    cardTop = Math.max(cardHeight * .1 + 6, (room - cardHeight) * .72) + 20
    book.style.setProperty('--cw', `${cardWidth.toFixed(1)}px`)
    book.style.setProperty('--ch', `${cardHeight.toFixed(1)}px`)
    book.style.setProperty('--top', `${cardTop.toFixed(1)}px`)
    place()
    farTop = book.getBoundingClientRect().top - section.querySelector('.poll-stage').getBoundingClientRect().top + cardTop - cardHeight * .12
    if (path) sway()
  }
  addEventListener('resize', () => size())

  // Dragging turns the fan under the finger; letting go throws it on to where it was heading.
  let drag = null
  let swiped = false
  book.addEventListener('pointerdown', event => {
    if (open >= 0 || busy) return
    swiped = Boolean(frame) && Math.abs(speed) > 1
    drag = {id: event.pointerId, x: event.clientX, y: event.clientY, from: pos, on: false, trail: [[event.timeStamp, event.clientX]]}
    stop()
  })
  book.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return
    const dx = event.clientX - drag.x
    if (!drag.on) {
      if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(event.clientY - drag.y)) return
      drag.on = swiped = true
      drag.x = event.clientX
      book.setPointerCapture(event.pointerId)
      return
    }
    pos = target = drag.from - dx / (cardWidth * .5)
    drag.trail.push([event.timeStamp, event.clientX])
    while (drag.trail.length > 2 && event.timeStamp - drag.trail[0][0] > 90) drag.trail.shift()
    place()
  })
  const release = event => {
    if (!drag || event.pointerId !== drag.id) return
    const trail = drag.trail
    const [t0, x0] = trail[0]
    const [t1, x1] = trail[trail.length - 1]
    // A finger that rested before lifting throws nothing.
    const thrown = drag.on && event.timeStamp - t1 < 80 && t1 > t0 ? -(x1 - x0) / (t1 - t0) * 1000 / (cardWidth * .5) : 0
    drag = null
    speed = Math.max(-14, Math.min(14, thrown))
    go(Math.round(pos + Math.max(-1.5, Math.min(1.5, speed * .1))))
  }
  book.addEventListener('pointerup', release)
  book.addEventListener('pointercancel', release)
  // The first time it comes into view the hand opens out, which says it can be moved.
  if (!reducedQuery.matches) new IntersectionObserver((entries, observer) => {
    if (!entries.some(entry => entry.isIntersecting)) return
    observer.disconnect()
    spread = .06
    pos = -1.2
    place()
    go(0)
  }, {threshold: .55}).observe(section.querySelector('.poll-stage'))

  // Reading. The card itself grows into a full screen: its colour spreads from the card's outline, the date,
  // number and quoted line travel from where they sat on the cover, and the letter arrives after them in turn.
  let open = -1
  let busy = false
  const full = make('div', 'poll-full')
  full.hidden = true
  full.setAttribute('role', 'dialog')
  full.setAttribute('aria-modal', 'true')
  const bg = make('div', 'poll-full-bg')
  const top = make('div', 'poll-full-top')
  const fullDate = make('div', 'poll-full-date')
  const fullIndex = make('span', 'poll-full-index')
  const close = make('button', 'poll-close')
  close.type = 'button'
  close.setAttribute('aria-label', '放回去')
  close.textContent = '×'
  top.append(fullDate, fullIndex, close)
  const scroller = make('div', 'poll-full-scroll')
  const fullNum = make('span', 'poll-num')
  fullNum.setAttribute('aria-hidden', 'true')
  const fullQuote = make('blockquote', 'poll-quote')
  const fullWords = make('p')
  fullQuote.append(fullWords)
  const rule = make('hr', 'poll-full-rule')
  const text = make('div', 'poll-full-letter')
  scroller.append(fullNum, fullQuote, rule, text)
  const pager = form.querySelector('.poll-pager').cloneNode(true)
  const steps = [...pager.querySelectorAll('.poll-step')]
  const like = pager.querySelector('.poll-like')
  const likeText = pager.querySelector('.poll-like-text')
  full.append(bg, top, scroller, pager)
  document.body.append(full)
  const stage = section.querySelector('.poll-stage')

  const refresh = () => {
    const number = open >= 0 ? open : current()
    cards.forEach((card, i) => card.classList.toggle('is-picked', boxes[i].checked))
    index.innerHTML = `<b>${String(number + 1).padStart(2, '0')}</b> / ${String(total).padStart(2, '0')}`
    fullIndex.textContent = `${number + 1} / ${total}`
    like.setAttribute('aria-pressed', String(boxes[number].checked))
    likeText.textContent = boxes[number].checked ? '已选' : '选这封'
    const n = picked().length
    count.textContent = n ? `已选 ${n} 封` : ''
    gate()
  }
  const fill = number => {
    const letter = letters[number]
    fullDate.replaceChildren(dateLine(letter))
    fullNum.textContent = String(number + 1).padStart(2, '0')
    fullWords.textContent = letter.quote
    text.replaceChildren(...letter.paragraphs.map(line => { const paragraph = make('p'); paragraph.textContent = line; return paragraph }))
    scroller.scrollTop = 0
    full.setAttribute('aria-label', `${letter.date} 的情书`)
    const colours = getComputedStyle(cards[number])
    const colour = colours.getPropertyValue('--c').trim()
    full.style.setProperty('--c', colour)
    full.style.setProperty('--t', colours.getPropertyValue('--t'))
  }
  const place2 = () => {
    const box = recap.getBoundingClientRect()
    full.style.setProperty('--x', `${Math.round(box.left)}px`)
    full.style.setProperty('--w', `${Math.round(box.width)}px`)
    full.style.top = `${Math.round(scrollY)}px`
    full.style.height = `${innerHeight}px`
  }
  addEventListener('resize', () => { if (open >= 0) place2() })
  const quick = reducedQuery.matches
  const ease = 'cubic-bezier(.32, .72, 0, 1)'
  const timing = {duration: 560, easing: ease}
  // The card's outline and the places its three pieces sit, measured while it rests in the middle of the fan.
  const measure = card => {
    const outline = card.getBoundingClientRect()
    const scale = outline.width / card.offsetWidth
    const piece = selector => {
      const element = card.querySelector(selector)
      const box = element.getBoundingClientRect()
      return {left: box.left, top: box.top, size: parseFloat(getComputedStyle(element).fontSize) * scale}
    }
    return {outline, radius: parseFloat(getComputedStyle(card.querySelector('.poll-face')).borderRadius) * scale, date: piece('.poll-strip > span'), num: piece('.poll-num'), quote: piece('.poll-quote')}
  }
  const outlineClip = ({outline, radius}) => {
    const box = bg.getBoundingClientRect()
    return `inset(${outline.top - box.top}px ${box.right - outline.right}px ${box.bottom - outline.bottom}px ${outline.left - box.left}px round ${radius}px)`
  }
  const screenClip = 'inset(0px 0px 0px 0px round 0px)'
  const pieces = from => [[fullDate.firstElementChild, from.date], [fullNum, from.num], [fullQuote, from.quote]].map(([element, start]) => {
    const end = element.getBoundingClientRect()
    const scale = start.size / parseFloat(getComputedStyle(element).fontSize)
    return [element, `translate(${start.left - end.left}px, ${start.top - end.top}px) scale(${scale})`]
  })
  const extras = () => [rule, ...[...text.children].slice(0, 6), pager]
  const enter = (delay = 0) => extras().forEach((element, order) => element.animate(
    [{opacity: 0, transform: 'translateY(22px)'}, {opacity: 1, transform: 'none'}], {duration: 460, delay: delay + order * 70, easing: ease, fill: 'backwards'}))
  const rest = () => { for (const animation of [...full.getAnimations({subtree: true}), ...behind.getAnimations()]) animation.cancel() }
  const behind = form
  const away = [{opacity: 1, transform: 'none'}, {opacity: .25, transform: 'scale(.94)'}]

  const openAt = async number => {
    if (open >= 0 || busy) return
    busy = true
    stop()
    pos = target = pos + positionOf(number)
    place()
    open = number
    held = cards[number]
    const from = measure(held)
    fill(number)
    refresh()
    place2()
    full.hidden = false
    document.documentElement.classList.add('poll-locked')
    held.style.visibility = 'hidden'
    if (!quick) {
      const moves = [bg.animate([{clipPath: outlineClip(from)}, {clipPath: screenClip}], timing)]
      for (const [element, start] of pieces(from)) moves.push(element.animate([{transformOrigin: '0 0', transform: start}, {transformOrigin: '0 0', transform: 'none'}], timing))
      for (const element of [fullIndex, close]) element.animate([{opacity: 0}, {opacity: 1}], {duration: 300, delay: 260, fill: 'backwards'})
      behind.animate(away, {...timing, fill: 'forwards'})
      enter(240)
      await Promise.all(moves.map(wait))
    }
    close.focus({preventScroll: true})
    busy = false
  }
  // Folding back uses nothing but moving and scaling, so the phone never has to redraw while it runs.
  // It starts from wherever things are: full screen, or part way down under a finger.
  // Only the movement is cleared; the layer's colour and place live in the same style attribute.
  const settle2 = () => {
    full.style.transform = full.style.transformOrigin = full.style.willChange = ''
    behind.removeAttribute('style')
  }
  const fit = (seen, natural) => `translate(${seen.left - natural.left}px, ${seen.top - natural.top}px) scale(${seen.width / natural.width}, ${seen.height / natural.height})`
  const hold = (element, transform, opacity = 1) => ({transformOrigin: '0 0', transform, opacity})
  const shut = async (pulled = false) => {
    if (open < 0 || busy) return
    busy = true
    const card = cards[open]
    held = null
    place()
    card.style.visibility = 'hidden'
    if (!quick) {
      const words = [rule, text, pager, fullIndex, close]
      // Closed from further down the letter: it fades first, then the cover comes back to the top.
      if (scroller.scrollTop > 0) {
        await wait(scroller.animate([{opacity: 1}, {opacity: 0}], {duration: 150, fill: 'forwards'}))
        scroller.scrollTop = 0
        for (const animation of scroller.getAnimations()) animation.cancel()
      }
      const cover = [fullDate.firstElementChild, fullNum, fullQuote]
      const seen = new Map([bg, ...cover, ...words].map(element => [element, element.getBoundingClientRect()]))
      const opacity = new Map(words.map(element => [element, getComputedStyle(element).opacity]))
      const background = pulled ? {opacity: behind.style.opacity, transform: behind.style.transform} : away[1]
      settle2()
      for (const animation of [...full.getAnimations({subtree: true}), ...behind.getAnimations()]) animation.cancel()
      const to = measure(card)
      behind.animate([background, away[0]], {...timing, duration: 440})
      const fold = {duration: 460, easing: 'cubic-bezier(.33, .1, .2, 1)', fill: 'forwards'}
      const moves = words.map(element => {
        const at = fit(seen.get(element), element.getBoundingClientRect())
        return element.animate([hold(element, at, opacity.get(element)), hold(element, at, 0)], {duration: 140, fill: 'forwards'})
      })
      // The colour is flat, so it can simply be squeezed into the card's outline; its corners are set for the end size.
      const natural = bg.getBoundingClientRect()
      bg.style.borderRadius = `${to.radius * natural.width / to.outline.width}px / ${to.radius * natural.height / to.outline.height}px`
      moves.push(bg.animate([hold(bg, fit(seen.get(bg), natural)), hold(bg, fit(to.outline, natural))], fold))
      for (const [element, end] of pieces(to)) moves.push(element.animate([hold(element, fit(seen.get(element), element.getBoundingClientRect())), hold(element, end)], fold))
      await Promise.all(moves.map(wait))
    }
    open = -1
    place()
    full.hidden = true
    rest()
    settle2()
    bg.removeAttribute('style')
    document.documentElement.classList.remove('poll-locked')
    refresh()
    card.focus({preventScroll: true})
    busy = false
  }
  const turn = async by => {
    if (open < 0 || busy) return
    busy = true
    // Round and round, like the fan; the fan underneath follows, so closing returns to this letter.
    const next = mod(open + by)
    const slide = [fullDate, scroller]
    if (!quick) await Promise.all(slide.map(element => wait(element.animate([{opacity: 1, transform: 'none'}, {opacity: 0, transform: `translateX(${by * -7}%)`}], {duration: 170, easing: 'ease-in', fill: 'forwards'}))))
    open = next
    held = cards[next]
    pos = target = pos + positionOf(next)
    place()
    held.style.visibility = 'hidden'
    fill(next)
    refresh()
    if (!quick) {
      for (const element of slide) for (const animation of element.getAnimations()) animation.cancel()
      for (const element of [fullDate, fullNum, fullQuote]) element.animate([{opacity: 0, transform: `translateX(${by * 9}%)`}, {opacity: 1, transform: 'none'}], {duration: 360, easing: ease})
      enter(80)
    }
    busy = false
  }
  cards.forEach((card, number) => {
    // A tap on the middle card opens it; a tap on one at the side brings it to the middle.
    card.addEventListener('click', () => {
      if (swiped) { swiped = false; return }
      if (Math.abs(positionOf(number)) < .5) openAt(number)
      else go(Math.round(pos + positionOf(number)))
    })
    card.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openAt(number) } })
  })
  close.addEventListener('click', () => shut())
  // Pulling down on an open letter carries the words and the card with the finger; let go far enough, or with
  // a flick, and it goes on into the fan. Only from the top of the letter, so reading is never interrupted.
  let pull = null
  // Under the finger the whole letter is one layer that moves down and shrinks a little. Its outline is set once,
  // when the pull begins, and after that each frame only moves it.
  const pullTo = distance => {
    pull.distance = distance
    if (pull.frame) return
    pull.frame = requestAnimationFrame(() => {
      if (!pull) return
      pull.frame = 0
      const part = Math.min(1, pull.distance / (innerHeight * .5))
      full.style.transform = `translate3d(0, ${pull.distance}px, 0) scale(${1 - .1 * part})`
      behind.style.opacity = String(.25 + .75 * part)
      behind.style.transform = `scale(${.94 + .06 * part})`
    })
  }
  const lift = () => {
    for (const animation of [...full.getAnimations({subtree: true}), ...behind.getAnimations()]) animation.cancel()
    full.style.transformOrigin = '50% 0'
    full.style.willChange = 'transform'
    bg.style.inset = '0'
    bg.style.borderRadius = '36px'
    behind.style.opacity = '.25'
    behind.style.transform = 'scale(.94)'
  }
  full.addEventListener('touchstart', event => {
    pull = open < 0 || busy || event.touches.length > 1 ? null : {x: event.touches[0].clientX, y: event.touches[0].clientY, base: null, distance: 0, frame: 0, trail: [], inText: scroller.contains(event.target)}
  }, {passive: true})
  full.addEventListener('touchmove', event => {
    if (!pull) return
    const touch = event.touches[0]
    const dx = touch.clientX - pull.x
    const dy = touch.clientY - pull.y
    if (pull.base === null) {
      if (Math.abs(dx) > Math.abs(dy)) { if (Math.abs(dx) > 8) pull = null; return }
      if (dy > 0 && scroller.scrollTop <= 0 && event.cancelable) {
        pull.base = touch.clientY
        lift()
      } else {
        // Nothing but the text may scroll while a letter is open.
        if (!pull.inText && event.cancelable) event.preventDefault()
        return
      }
    }
    event.preventDefault()
    pull.trail.push([event.timeStamp, touch.clientY])
    while (pull.trail.length > 2 && event.timeStamp - pull.trail[0][0] > 100) pull.trail.shift()
    pullTo(Math.max(0, touch.clientY - pull.base))
  }, {passive: false})
  const letGo = async event => {
    if (!pull || pull.base === null) { pull = null; return }
    const {distance, trail, frame} = pull
    cancelAnimationFrame(frame)
    pull = null
    const [t0, y0] = trail[0] ?? [0, 0]
    const [t1, y1] = trail[trail.length - 1] ?? [0, 0]
    const speed = t1 > t0 && event.timeStamp - t1 < 90 ? (y1 - y0) / (t1 - t0) : 0
    if (event.type === 'touchend' && (distance > 110 || (distance > 24 && speed > .55))) { shut(true); return }
    // Not far enough: it settles back.
    busy = true
    const back = {duration: 340, easing: ease, fill: 'forwards'}
    const moves = [full.animate([{transform: full.style.transform || 'none'}, {transform: 'none'}], back),
      behind.animate([{opacity: behind.style.opacity, transform: behind.style.transform}, away[1]], back)]
    await Promise.all(moves.map(wait))
    settle2()
    bg.removeAttribute('style')
    for (const animation of moves) animation.cancel()
    behind.animate([away[1], away[1]], {duration: 1, fill: 'forwards'})
    busy = false
  }
  full.addEventListener('touchend', letGo)
  full.addEventListener('touchcancel', letGo)
  steps.forEach((button, side) => button.addEventListener('click', () => turn(side ? 1 : -1)))
  like.addEventListener('click', () => { if (open < 0) return; const box = boxes[open]; box.checked = !box.checked; box.dispatchEvent(new Event('change', {bubbles: true})) })
  form.addEventListener('change', () => { writeStore(pollKey, {answers: {[question.dataset.q]: picked()}}); refresh() })
  form.addEventListener('submit', event => event.preventDefault())
  document.addEventListener('keydown', event => {
    if (open < 0) {
      if (!book.contains(document.activeElement) || (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft')) return
      go(Math.round(target) + (event.key === 'ArrowRight' ? 1 : -1))
      return
    }
    if (event.key === 'Escape') shut()
    else if (event.key === 'ArrowRight') turn(1)
    else if (event.key === 'ArrowLeft') turn(-1)
  })
  // A sideways swipe on the open letter turns to its neighbour.
  let start = null
  full.addEventListener('pointerdown', event => { start = {x: event.clientX, y: event.clientY} })
  full.addEventListener('pointerup', event => {
    if (!start) return
    const dx = event.clientX - start.x
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(event.clientY - start.y) * 1.5) turn(dx < 0 ? 1 : -1)
    start = null
  })
  full.addEventListener('pointercancel', () => { start = null })

  // The line belongs to the background, not to the queue. Down the right of the title it is the chapter's own line;
  // from just under the title it is drawn on the pinned stage, so it holds perfectly still while the page scrolls:
  // it crosses the open sky above the far end of the queue, passes behind the cards, and comes down their left side
  // to where the next chapter picks it up. Turning the cards only lets the sky part drift a few pixels.
  const path = section.querySelector('.chapter-line-path')
  const svg = section.querySelector('.chapter-line')
  const head = section.querySelector('.poll-head')
  const sky = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  sky.classList.add('poll-sky')
  sky.setAttribute('aria-hidden', 'true')
  const skyPath = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  sky.append(skyPath)
  stage.prepend(sky)
  const f = n => n.toFixed(1)
  // One unbroken line through a handful of points that move as the cards turn. It is drawn as a Catmull-Rom spline,
  // which bends smoothly through every point, so whether a stretch is nearly straight or curved there is never a corner.
  // Both ends leave and arrive straight up and down, so they run on from the lines above and below without a kink.
  const spline = given => {
    const first = given[0]
    const last = given[given.length - 1]
    const points = [[given[1][0], first[1] - (given[1][1] - first[1])], ...given, [given[given.length - 2][0], last[1] + (last[1] - given[given.length - 2][1])]]
    let d = `M${f(first[0])} ${f(first[1])}`
    for (let i = 1; i < points.length - 2; i++) {
      const [p0, p1, p2, p3] = [points[i - 1], points[i], points[i + 1], points[i + 2]]
      d += ` C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`
    }
    return d
  }
  const sway = () => {
    const box = svg.viewBox.baseVal
    if (!box.width || !box.height) return
    const W = box.width
    const stageBox = stage.getBoundingClientRect()
    const offset = stageBox.top - section.getBoundingClientRect().top
    const S = stageBox.height
    // The line starts turning beside the lower half of the title, so the bend is wide and gentle.
    // Layout positions, not the screen box: the title is still sliding in while the line draws.
    const under = head.offsetTop + head.offsetHeight - 88
    const far = Math.max(under + 40, farTop)
    path.style.strokeDasharray = 'none'
    // The stage draws the whole line, from the top edge of the chapter, so it can walk in as one stroke.
    path.style.opacity = '0'
    // A still line: down the right of the title, across the open sky above the far end of the queue,
    // then down the left margin clear of every card. One smooth spline, no corners.
    const left = W * .035
    const ax = W * .88
    // One long, easy S: down the right of the title, across behind the queue, and down the left margin.
    // Both ends run straight up and down, and the long handles keep every part of the turn gentle.
    const end = far
    const reach = (end - under) * .6
    skyPath.setAttribute('d', `M${f(ax)} ${f(-offset)} L${f(ax)} ${f(under)} C${f(ax)} ${f(under + reach)} ${f(left)} ${f(end - reach)} ${f(left)} ${f(end)} L${f(left)} ${f(S)}`)
    skyPath.style.strokeWidth = getComputedStyle(path).strokeWidth
    sky.classList.add('is-on')
  }
  if (path) {
    // It walks every time the page is turned to, like the other chapter lines: from the top, or from below coming back.
    let walked = false
    new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || walked) return
      walked = true
      sway()
      skyPath.style.visibility = ''
      if (reducedQuery.matches) return
      const length = skyPath.getTotalLength()
      const start = entry.boundingClientRect.top < 0 ? -length : length
      skyPath.animate([{strokeDasharray: `${length} ${length + 4}`, strokeDashoffset: start}, {strokeDasharray: `${length} ${length + 4}`, strokeDashoffset: 0}], {duration: 1800, easing: 'cubic-bezier(.5, 0, .15, 1)', fill: 'backwards'})
    }, {rootMargin: '-8% 0px -8% 0px'}).observe(section)
    new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting || reducedQuery.matches) return
      walked = false
      skyPath.style.visibility = 'hidden'
    }, {rootMargin: '-3px 0px -3px 0px'}).observe(section)
    if (!reducedQuery.matches) skyPath.style.visibility = 'hidden'
    addEventListener('load', sway)
    addEventListener('scroll', sway, {passive: true})
    recap.addEventListener('lines-drawn', sway)
  }

  size()
  refresh()
  if (path) sway()
}

/**
 * 反馈表: one screen per step. Answers live in `state`, are kept on this phone, and on submit go to the server
 * (POST /api/feedback, when the site is served by one) and into a report image she can save or share.
 */
/** The dog's snot runs out of the nose, hangs, then is sniffed back; it runs again 0.4 s after the sniff, only while the cover is on screen. */
function startDrip(cover) {
  const svg = cover.querySelector('.fb-drip')
  if (!svg) return
  const sniff = cover.querySelector('.fb-dog-sniff')
  const fill = svg.querySelector('.fb-drip-fill')
  const line = svg.querySelector('.fb-drip-line')
  const L0 = 35, L1 = 92
  const shape = length => {
    const bottom = 213 + length
    const wide = 5.5 + Math.min(1, (length - L0) / 30) * 0.8
    const l = 161.5 - wide, r = 161.5 + wide
    const side = `M159.6 212 C158.2 220 ${l} 226 ${l} ${bottom - 8} C${l} ${bottom + 1} ${r} ${bottom + 1} ${r} ${bottom - 8} C${r} 226 164.6 220 163.4 212`
    line.setAttribute('d', side)
    fill.setAttribute('d', side + ' Z')
  }
  // The drawn drip always covers the picture's own, so nothing jumps when the motion starts.
  shape(L0)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const ease = t => t * t * (3 - 2 * t)
  const FLOW = 1800, HANG = 3100, SNIFF = 3500, CYCLE = 3900
  let visible = false, timer = 0, start = 0
  const frame = now => {
    timer = 0
    if (!visible || document.hidden) return
    const t = (now - start) % CYCLE
    const sniffing = t >= HANG && t < SNIFF
    if (!sniffing) shape(t < FLOW ? L0 + (L1 - L0) * ease((t / FLOW) ** 2) : t < HANG ? L1 : L0)
    svg.classList.toggle('is-off', sniffing)
    sniff.classList.toggle('is-on', sniffing)
    timer = requestAnimationFrame(frame)
  }
  const play = () => { if (!timer) { start = performance.now(); timer = requestAnimationFrame(frame) } }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (visible) play(); else { svg.classList.remove('is-off'); sniff.classList.remove('is-on'); shape(L0) }
  }, {threshold: .5}).observe(cover)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) play() })
}

function startFeedback() {
  const section = recap.querySelector('[data-feedback]')
  if (!section) return
  const cover = section.querySelector('.fb-cover')
  if (cover) startDrip(cover)
  const storageKey = 'recap-2026-feedback'
  const form = section.querySelector('.fb-form')
  const steps = [...form.querySelectorAll('.fb-step')]
  const status = form.querySelector('.fb-status')
  const submitButton = form.querySelector('[data-go="submit"]')
  const report = section.querySelector('.fb-report')
  const state = Object.assign({picks: {}, customs: {}, single: {}, texts: {}, strokes: [], submitted: false}, readStore(storageKey))

  // Answers kept from an earlier version could list the same choice twice.
  for (const [id, picks] of Object.entries(state.picks)) state.picks[id] = [...new Set(picks)]
  const stepOf = id => steps.find(step => step.dataset.step === id)
  const save = () => writeStore(storageKey, state)
  const say = text => { status.textContent = text }

  // --- option lists (rank / multi / pick), with her own added options -------------------------------------------
  function addChip(step, label) {
    const holder = step.querySelector('.fb-chips')
    if ([...holder.querySelectorAll('input')].some(box => box.value === label)) return
    const row = document.createElement('label')
    row.className = 'fb-chip'
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.name = step.dataset.step
    box.value = label
    const rank = document.createElement('b')
    rank.className = 'fb-rank'
    rank.setAttribute('aria-hidden', 'true')
    const text = document.createElement('span')
    text.textContent = label
    row.append(box, rank, text)
    holder.append(row)
  }
  function paint(step) {
    const id = step.dataset.step
    const picks = state.picks[id] ?? []
    const limit = Number(step.dataset.limit) || Infinity
    for (const box of step.querySelectorAll('.fb-chips input')) {
      const place = picks.indexOf(box.value)
      box.checked = place >= 0
      box.disabled = place < 0 && picks.length >= limit
      box.closest('.fb-chip').classList.toggle('is-full', box.disabled)
      const badge = box.closest('.fb-chip').querySelector('.fb-rank')
      badge.textContent = place >= 0 && step.dataset.type === 'rank' ? String(place + 1) : ''
    }
  }
  for (const step of steps) {
    const id = step.dataset.step
    for (const label of state.customs[id] ?? []) addChip(step, label)
    if (step.querySelector('.fb-chips')) paint(step)
    for (const radio of step.querySelectorAll('input[type="radio"]')) radio.checked = radio.value === state.single[id]
    const text = step.querySelector('.fb-message')
    if (text) text.value = state.texts[id] ?? ''
    const terms = step.querySelector('.fb-terms-text')
    if (terms) terms.value = state.texts.terms ?? ''
  }

  form.addEventListener('change', event => {
    const box = event.target
    const step = box.closest('.fb-step')
    if (!step) return
    const id = step.dataset.step
    if (box.type === 'radio') state.single[id] = box.value
    else if (box.type === 'checkbox') {
      let picks = (state.picks[id] ?? []).filter(label => label !== box.value)
      if (box.checked) {
        const exclusive = step.dataset.exclusive
        picks = exclusive && box.value === exclusive ? [] : picks.filter(label => label !== exclusive)
        picks.push(box.value)
      }
      state.picks[id] = picks
      paint(step)
    }
    save()
  })
  form.addEventListener('input', event => {
    if (event.target.matches('.fb-message')) state.texts[event.target.closest('.fb-step').dataset.step] = event.target.value
    if (event.target.matches('.fb-terms-text')) state.texts.terms = event.target.value
    save()
  })
  for (const step of steps) {
    const field = step.querySelector('.poll-other input')
    if (!field) continue
    const add = () => {
      const label = field.value.trim()
      if (!label) return
      const id = step.dataset.step
      const known = [...step.querySelectorAll('.fb-chips input')].some(box => box.value === label)
      if (!known) { (state.customs[id] ??= []).push(label); addChip(step, label) }
      const limit = Number(step.dataset.limit) || Infinity
      const picks = (state.picks[id] ?? []).filter(entry => entry !== step.dataset.exclusive)
      if (!picks.includes(label) && picks.length < limit) picks.push(label)
      state.picks[id] = picks
      paint(step)
      field.value = ''
      save()
    }
    const button = step.querySelector('.poll-add')
    // The field keeps the keyboard until the tap on 添加 has landed, so the page never moves from under the finger.
    button.addEventListener('mousedown', event => event.preventDefault())
    button.addEventListener('click', () => { add(); field.blur() })
    // The keyboard's done key adds the entry and puts the keyboard away. Enter while choosing Chinese characters is not it.
    field.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); add(); field.blur() } })
  }

  // --- signature pad --------------------------------------------------------------------------------------------
  const pad = form.querySelector('.fb-pad')
  const ink = () => getComputedStyle(recap).getPropertyValue('--forest').trim() || '#0b3c2e'
  // Strokes are stored as fractions of the pad width, so the same signature redraws at any size (pad, report).
  const padRatio = .42
  const stroke = (context, points, color, scale) => {
    context.lineCap = context.lineJoin = 'round'
    context.lineWidth = Math.max(2.6, scale * .0097)
    context.strokeStyle = color
    context.beginPath()
    points.forEach(([x, y], position) => position ? context.lineTo(x * scale, y * scale) : context.moveTo(x * scale, y * scale))
    if (points.length === 1) context.lineTo(points[0][0] * scale + .1, points[0][1] * scale)
    context.stroke()
  }
  function drawPad() {
    const ratio = devicePixelRatio || 1
    const width = pad.clientWidth
    if (!width) return
    pad.width = Math.round(width * ratio)
    pad.height = Math.round(width * padRatio * ratio)
    const context = pad.getContext('2d')
    context.scale(ratio, ratio)
    for (const points of state.strokes) stroke(context, points, ink(), width)
  }
  let drawing = null
  const spot = event => { const box = pad.getBoundingClientRect(); return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.width] }
  // A stroke often begins just outside the box, and some iPhones scroll under it despite touch-action: none. So from a
  // little above the box to the bottom of this screen a finger never scrolls; the title area above still does.
  const signStep = pad.closest('.fb-step')
  let holds = false
  signStep.addEventListener('touchstart', event => {
    holds = Boolean(drawing) || event.touches[0].clientY > pad.getBoundingClientRect().top - 40
    if (event.target === pad) event.preventDefault()
  }, {passive: false})
  signStep.addEventListener('touchmove', event => { if (holds || drawing) event.preventDefault() }, {passive: false})
  pad.addEventListener('pointerdown', event => {
    pad.setPointerCapture(event.pointerId)
    drawing = [spot(event)]
    state.strokes.push(drawing)
    drawPad()
    event.preventDefault()
  })
  pad.addEventListener('pointermove', event => {
    if (!drawing) return
    const batch = event.getCoalescedEvents?.() ?? []
    for (const moved of batch.length ? batch : [event]) drawing.push(spot(moved))
    drawPad()
  })
  const lift = () => { if (!drawing) return; drawing = null; save(); refresh() }
  pad.addEventListener('pointerup', lift)
  pad.addEventListener('pointercancel', lift)
  form.querySelector('.fb-clear').addEventListener('click', () => { state.strokes = []; save(); drawPad(); refresh() })
  addEventListener('resize', drawPad)

  // --- stepping -------------------------------------------------------------------------------------------------
  function refresh() {
    submitButton.disabled = !state.strokes.length
    say(state.strokes.length ? '' : '请先签名')
  }
  refresh()
  requestAnimationFrame(drawPad)

  // Down to the next question: quick off the mark, then easing to a stop. Touching or wheeling stops it at once.
  let flight = 0
  function glideTo(target, duration) {
    cancelAnimationFrame(flight)
    const from = scrollY
    const distance = target - from
    if (reducedQuery.matches || Math.abs(distance) < 4) { scrollTo({top: target, behavior: 'instant'}); return }
    const length = duration ?? Math.min(1500, 700 + Math.abs(distance) * .35)
    const start = performance.now()
    // Snapping would pull every step of a scripted glide back, so it is off until the glide ends.
    const snap = value => { document.documentElement.style.scrollSnapType = value }
    const stop = () => { cancelAnimationFrame(flight); snap('') }
    snap('none')
    for (const type of ['wheel', 'touchstart', 'keydown']) addEventListener(type, stop, {once: true, passive: true})
    const tick = now => {
      const progress = clamp01((now - start) / length)
      scrollTo({top: from + distance * (1 - (1 - progress) ** 4), behavior: 'instant'})
      if (progress < 1) flight = requestAnimationFrame(tick)
      else snap('')
    }
    flight = requestAnimationFrame(tick)
  }
  const glideToStep = (step, duration) => glideTo(scrollY + step.getBoundingClientRect().top, duration)

  // --- the foot of the report -----------------------------------------------------------------------------------
  // The report is several screens long, and iPhone Safari does not reliably hold a snap point at the foot of a page that
  // long. So once a scroll near its end has come to rest, the page is settled by hand: on the report's last screen, or,
  // if that screen had already been reached and is being left, on the song.
  let foot = null // unknown until a scroll has been seen, so a refresh on the song is left where it is
  let quiet = 0
  let held = false
  // iPhone Safari draws and snaps down to the very bottom of the screen, well past innerHeight and past 100lvh too (about
  // 96px past on a current iPhone). Settling against that height keeps this from resting higher than the snap does.
  const screen = document.createElement('div')
  Object.assign(screen.style, {position: 'fixed', top: '0', left: '0', width: '0', height: matchMedia('(pointer: coarse) and (max-width: 600px)').matches ? 'calc(100lvh + 96px)' : '100lvh', visibility: 'hidden', pointerEvents: 'none'})
  document.body.append(screen)
  function settle() {
    if (held || report.hidden) return
    const height = screen.offsetHeight || innerHeight
    const bottom = section.getBoundingClientRect().bottom
    if (bottom >= height * 1.35) { foot = 'above'; return }
    // A flick from higher up that ran past the foot comes back to it, so the foot is never skipped.
    if (bottom <= 2 && !(foot === 'above' && bottom > -height * .5)) { foot = 'song'; return }
    if (Math.abs(bottom - height) <= 2) { foot = 'end'; return }
    const onward = (foot === 'end' && bottom < height * .85) || (foot === 'song' && bottom < height * .15)
    foot = onward ? 'song' : 'end'
    glideTo(scrollY + bottom - (onward ? 0 : height), 380)
  }
  const rest = () => { clearTimeout(quiet); quiet = setTimeout(settle, 140) }
  // Page snapping makes a long page feel heavy: a flick loses its momentum. It is switched off while the report fills
  // the screen, and comes back as soon as either end of the report is left.
  const free = () => {
    const reading = !report.hidden && report.getBoundingClientRect().top <= 4 && section.getBoundingClientRect().bottom >= (screen.offsetHeight || innerHeight) - 4
    document.documentElement.classList.toggle('fb-reading', reading)
  }
  addEventListener('scroll', () => { free(); rest() }, {passive: true})
  addEventListener('place-again', () => requestAnimationFrame(free))
  addEventListener('touchstart', () => { held = true }, {passive: true})
  for (const type of ['touchend', 'touchcancel']) addEventListener(type, () => { held = false; rest() }, {passive: true})

  // --- typing ---------------------------------------------------------------------------------------------------
  // The keyboard covers the lower half of the screen, and page snapping would not let the field be brought above it (or
  // would carry the page on to the next question). So while a field has focus, snapping is off and the field is lifted
  // near the top; when the keyboard is put away the question settles back into place.
  const isField = element => element?.matches?.('.poll-other input, textarea.poll-text')
  let settling = 0
  form.addEventListener('focusin', event => {
    const field = event.target
    if (!isField(field)) return
    clearTimeout(settling)
    cancelAnimationFrame(flight)
    document.documentElement.style.scrollSnapType = 'none'
    scrollTo({top: scrollY + field.getBoundingClientRect().top - innerHeight * .24, behavior: 'smooth'})
  })
  form.addEventListener('focusout', event => {
    const step = event.target.closest('.fb-step')
    if (!isField(event.target) || !step) return
    // Back at once, together with the closing keyboard. Only one turn is waited, so moving to another field does not jump.
    clearTimeout(settling)
    settling = setTimeout(() => {
      if (isField(document.activeElement)) return
      document.documentElement.style.scrollSnapType = ''
      glideToStep(step, 420)
    })
  })

  // --- the report image -----------------------------------------------------------------------------------------
  const data = () => {
    const letters = readStore(pollKey).answers?.['favorite-letters'] ?? []
    const prompts = Object.fromEntries(steps.map(step => [step.dataset.step, step.querySelector('.fb-question small')?.textContent.replace(/^.*· /, '')]))
    return {
      overall: state.single.overall ?? '', strengths: state.picks.strengths ?? [], issues: state.picks.issues ?? [],
      upgrades: state.picks.upgrades ?? [], letters, message: (state.texts.message ?? '').trim(),
      renewal: state.single.renewal ?? '', terms: (state.texts.terms ?? '').trim(), prompts
    }
  }
  // The report is drawn as one tall picture in the form's own language: the yellow cover with the two of them,
  // one ruled entry per question, the decision in a dark block, and her signature.
  function paintReport(canvas, answers, art) {
    const W = 1080, M = 76, inner = W - M * 2
    const forest = ink()
    const cream = getComputedStyle(recap).getPropertyValue('--cream').trim() || '#faecd8'
    const yellow = '#ffc53b'
    const family = '-apple-system, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'
    const layout = (context, draw, heights) => {
      context.textBaseline = 'alphabetic'
      const font = (size, weight) => { context.font = `${weight} ${size}px ${family}` }
      const wrap = (value, width) => {
        const lines = []
        for (const paragraph of String(value).split(/\n/)) {
          let line = ''
          for (const char of paragraph) {
            if (context.measureText(line + char).width > width && line) {
              // Chinese punctuation never starts a line.
              if (/[，。！？、；：）」』”’]/.test(char)) { lines.push(line + char); line = ''; continue }
              lines.push(line); line = char
            } else line += char
          }
          if (line) lines.push(line)
        }
        return lines
      }
      const paint = (value, x, y, color, alpha = 1) => {
        if (!draw) return
        context.globalAlpha = alpha; context.fillStyle = color; context.fillText(value, x, y); context.globalAlpha = 1
      }
      // Writes wrapped text below y and returns where it ends.
      const text = (value, x, y, width, size, weight, color, {leading = 1.4, alpha = 1} = {}) => {
        font(size, weight)
        for (const line of wrap(value, width)) { paint(line, x, y + size * (leading + .72) / 2, color, alpha); y += size * leading }
        return y
      }
      const box = (x, y, width, height, radius, color, alpha = 1) => {
        if (!draw) return
        context.globalAlpha = alpha; context.fillStyle = color; context.beginPath(); context.roundRect(x, y, width, height, radius); context.fill(); context.globalAlpha = 1
      }
      const rule = y => box(M, y, inner, 2, 0, forest, .2)

      // --- the head -------------------------------------------------------------------------------------------
      box(0, 0, W, heights.head ?? 0, 0, yellow)
      font(360, 900); context.letterSpacing = '-18px'; paint('2026', 26, 400, '#f3b21c'); context.letterSpacing = '0px'
      let y = text(answers.subtitle, M, 70, inner, 30, 400, forest)
      y = text(answers.title.replace('年度', '\n年度'), M, y + 96, inner, 112, 900, forest, {leading: 1.16})
      y += 46
      const meta = answers.meta.split('|').map(entry => entry.split('：'))
      rule(y)
      const cell = (entry, x, top, width, size) => {
        const under = text(entry[0], x, top + 24, width, 30, 400, forest, {alpha: .7})
        return text(entry[1] ?? '', x, under + 4, width, size, 850, forest, {leading: 1.3}) + 24
      }
      const pairEnd = Math.max(cell(meta[0], M, y, inner / 2 - 30, 58), cell(meta[1], M + inner / 2 + 36, y, inner / 2 - 36, 58))
      box(M + inner / 2, y, 2, pairEnd - y, 0, forest, .2)
      y = pairEnd
      rule(y)
      y = cell(meta[2], M, y, inner, 42)
      rule(y)
      // The two look in from the sides, standing on the edge of the yellow.
      const floor = y + 470
      if (draw && art.cat && art.dog) {
        context.save(); context.beginPath(); context.rect(0, y, W, floor - y); context.clip()
        context.drawImage(art.cat, -40, floor - 440, 360, 360 * art.cat.height / art.cat.width)
        context.drawImage(art.dog, W - 340 + 48, floor - 370, 340, 340 * art.dog.height / art.dog.width)
        context.restore()
      }
      y = floor
      heights.head = y

      // --- one entry per question -----------------------------------------------------------------------------
      const left = M + 150, width = inner - 150
      const entry = (number, color, label, body, last = false) => {
        y += 54
        font(76, 900); paint(number, M, y + 62, color)
        const under = text(label, left, y, width, 32, 400, forest, {alpha: .7})
        y = body(under + 14) + 54
        if (!last) rule(y)
      }
      const empty = top => text('（没有选）', left, top, width, 36, 400, forest, {alpha: .55})
      const list = (items, color, mark) => top => {
        if (!items.length) return empty(top)
        items.forEach((item, place) => {
          mark(place, top + 33, color)
          top = text(item, left + 70, top, width - 70, 42, 800, forest, {leading: 1.56}) + 14
        })
        return top - 14
      }
      const rank = (place, middle, color) => {
        box(left, middle - 24, 48, 48, 24, color)
        font(28, 900); context.textAlign = 'center'; paint(String(place + 1), left + 24, middle + 10, forest); context.textAlign = 'left'
      }
      const heart = (place, middle, color) => { font(36, 400); paint('♥', left + 4, middle + 13, color) }
      const chips = (items, color) => top => {
        if (!items.length) return empty(top)
        font(34, 650)
        let x = left
        let row = top
        for (const item of items) {
          const wide = Math.min(width, context.measureText(item).width + 56)
          if (x + wide > left + width && x > left) { x = left; row += 90 }
          if (draw) { context.strokeStyle = color; context.lineWidth = 3; context.beginPath(); context.roundRect(x, row, wide, 72, 36); context.stroke() }
          font(34, 650); paint(item, x + 28, row + 48, forest)
          x += wide + 18
        }
        return row + 72
      }
      entry('01', '#ff6931', answers.prompts.overall, top => answers.overall ? text(answers.overall, left, top, width, 52, 900, forest) : empty(top))
      entry('02', '#e0970f', `${answers.prompts.strengths} · 前三名`, list(answers.strengths, yellow, rank))
      entry('03', '#e8604c', answers.prompts.issues, chips(answers.issues, '#e8604c'))
      entry('04', '#ff8a7e', '2027 升级计划', chips(answers.upgrades, '#ff8a7e'))
      if (answers.message) entry('05', '#e0970f', '小猫想说的', top => text(answers.message, left, top, width, 40, 650, forest, {leading: 1.7}))
      entry('♥', '#ff6931', '最喜欢的情书', list(answers.letters, '#ff6931', heart), true)

      // --- the decision ---------------------------------------------------------------------------------------
      y += 26
      const start = y
      box(M - 24, start, inner + 48, heights.verdict ?? 0, 44, forest)
      font(76, 900); paint('06', M + 26, y + 112, yellow)
      y = text(answers.prompts.renewal, M + 26, y + 148, inner - 52, 30, 400, cream, {alpha: .75})
      y = text(answers.renewal || '（没有选）', M + 26, y + 18, inner - 52, 60, 900, yellow, {leading: 1.36})
      if (answers.terms) {
        y += 30
        box(M + 26, y, 64, 3, 0, cream, .35)
        y = text(`补充条款：${answers.terms}`, M + 26, y + 24, inner - 52, 34, 400, cream, {leading: 1.6})
      }
      y += 54
      heights.verdict = y - start

      // --- the signature --------------------------------------------------------------------------------------
      y += 54
      const signWidth = inner * .56
      const signTop = y
      y += Math.round(signWidth * padRatio) + 10
      box(M, y, signWidth, 2, 0, forest, .4)
      if (draw) {
        context.save(); context.translate(M, signTop)
        for (const points of state.strokes) stroke(context, points, forest, signWidth)
        context.restore()
      }
      text('评估人签名', M, y + 12, signWidth, 32, 400, forest, {alpha: .7})
      font(32, 400); context.textAlign = 'right'; paint(`日期：${answers.date}`, W - M, y + 48, forest, .7); context.textAlign = 'left'
      return y + 130
    }
    const heights = {}
    canvas.width = W
    const height = layout(canvas.getContext('2d'), false, heights)
    canvas.height = height
    const context = canvas.getContext('2d')
    context.fillStyle = cream
    context.fillRect(0, 0, W, height)
    layout(context, true, heights)
    return height
  }
  const picture = source => new Promise(resolve => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = source
  })
  async function makeReport() {
    const answers = data()
    answers.title = report.dataset.title
    answers.subtitle = section.querySelector('.fb-kicker')?.textContent ?? ''
    answers.meta = report.dataset.meta
    answers.date = report.dataset.date
    const [cat, dog] = await Promise.all([picture('media/fb-cat-peek.png'), picture('media/fb-dog-peek.png')])
    const canvas = document.createElement('canvas')
    paintReport(canvas, answers, {cat, dog})
    return new Promise(resolve => canvas.toBlob(blob => resolve(blob), 'image/png'))
  }
  let blobUrl = null
  async function showReport() {
    const blob = await makeReport()
    if (!blob) return
    if (blobUrl) URL.revokeObjectURL(blobUrl)
    blobUrl = URL.createObjectURL(blob)
    report.querySelector('.fb-image').src = blobUrl
    report.blob = blob
    form.hidden = true
    report.hidden = false
  }

  async function submit() {
    state.submitted = true
    state.submittedAt = new Date().toISOString()
    save()
    report.querySelector('.fb-sent').textContent = ''
    await showReport()
    glideTo(scrollY + report.getBoundingClientRect().top)
    // Hand the answers to the server when this site has one; without it the image is the way to send them.
    const sent = report.querySelector('.fb-sent')
    try {
      
      sent.textContent = '记得要发给小狗。'
    } catch {
      sent.textContent = '记得要发给小狗。'
    }
  }

  for (const button of form.querySelectorAll('.fb-next')) {
    button.addEventListener('click', () => {
      if (button.dataset.go === 'submit') { submit(); return }
      glideToStep(steps[steps.indexOf(button.closest('.fb-step')) + 1])
    })
  }
  form.addEventListener('submit', event => event.preventDefault())
  section.querySelector('.fb-redo').addEventListener('click', () => {
    state.submitted = false
    save()
    report.hidden = true
    form.hidden = false
    drawPad()
    glideToStep(steps[0])
  })
  // One tap saves. Where the phone offers its share sheet (a secure https address), that is used, with "save image" and
  // sending in one place; otherwise the picture is downloaded straight away. A web page cannot write into Photos itself.
  section.querySelector('.fb-share').addEventListener('click', async () => {
    if (!report.blob) return
    const note = section.querySelector('.fb-share-status')
    const name = '2026-小狗年度评估报告.png'
    const file = new File([report.blob], name, {type: 'image/png'})
    note.textContent = ''
    if (navigator.canShare?.({files: [file]})) {
      try { await navigator.share({files: [file]}); return } catch (error) { if (error?.name === 'AbortError') return }
    }
    const link = document.createElement('a')
    link.href = blobUrl
    link.download = name
    link.click()
  })

  // The report makes the page much taller once it is drawn, so a refresh puts the reader back in place after it.
  if (state.submitted) showReport().then(() => report.querySelector('.fb-image').decode()).then(() => dispatchEvent(new Event('place-again'))).catch(() => {})
}


/** The gift song: plays inside the page, with the Japanese lyrics following it line by line and an optional translation. */
function startGift() {
  const sheet = document.querySelector('[data-gift-sheet]')
  const open = document.querySelector('[data-gift-open]')
  if (!sheet || !open) return
  const audio = sheet.querySelector('audio')
  const list = sheet.querySelector('[data-gift-lines]')
  const items = [...list.children]
  const times = items.map(item => Number(item.dataset.t))
  const seek = sheet.querySelector('[data-gift-seek]')
  const toggle = sheet.querySelector('[data-gift-toggle]')
  const now = sheet.querySelector('[data-now]')
  const total = sheet.querySelector('[data-total]')
  const langs = [...sheet.querySelectorAll('[data-tr]')]
  const gift = document.querySelector('#gift')
  const mmss = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
  const store = readStore('recap-2026-gift')
  let active = -1
  let dragging = false

  const setLang = key => {
    sheet.dataset.tr = key
    for (const button of langs) button.setAttribute('aria-pressed', String(button.dataset.tr === key))
    writeStore('recap-2026-gift', {tr: key})
  }
  if (langs.length) setLang(langs.some(button => button.dataset.tr === store.tr) ? store.tr : langs[0].dataset.tr)
  for (const button of langs) button.addEventListener('click', () => setLang(button.dataset.tr))

  // A change of line is laid out at once, then played as movement and scale only, which the phone draws by itself
  // at full frame rate: nothing is measured or re-set while it runs.
  const showLine = (index, smooth) => {
    if (index === active) return
    const move = smooth && !reducedQuery.matches && !sheet.classList.contains('is-static')
    const was = move ? items.map(line => { const box = line.getBoundingClientRect(); return {y: box.top, h: box.height, s: box.height / (line.offsetHeight || 1)} }) : []
    active = index
    items.forEach((item, i) => { item.classList.toggle('is-active', i === index); item.classList.toggle('is-past', i < index) })
    const item = items[index]
    if (!item) return
    if (!move) { follow(item, smooth); return }
    cancelAnimationFrame(glide)
    for (const line of items) for (const running of line.getAnimations()) running.cancel()
    list.scrollTop = Math.max(0, item.offsetTop - (list.clientHeight - item.offsetHeight) / 2)
    const frame = list.getBoundingClientRect()
    items.forEach((line, i) => {
      const box = line.getBoundingClientRect()
      const from = was[i]
      if ((box.bottom < frame.top && from.y + from.h < frame.top) || (box.top > frame.bottom && from.y > frame.bottom)) return
      line.animate([
        {transform: `translateY(${from.y - box.top}px) scale(${from.s})`},
        {transform: `translateY(0px) scale(${box.height / (line.offsetHeight || 1)})`}
      ], {duration: 620, easing: 'cubic-bezier(.32, .72, 0, 1)'})
    })
  }
  // Lines change size as they take their turn, so the list is steered frame by frame to wherever the line now is.
  let glide = 0
  const follow = (item, smooth) => {
    cancelAnimationFrame(glide)
    const from = list.scrollTop
    const start = performance.now()
    const still = reducedQuery.matches
    const step = time => {
      const part = still ? 1 : Math.min(1, (time - start) / (smooth ? 650 : 520))
      const target = Math.max(0, item.offsetTop - (list.clientHeight - item.offsetHeight) / 2)
      list.scrollTop = smooth ? from + (target - from) * (1 - (1 - part) ** 3) : target
      if (part < 1) glide = requestAnimationFrame(step)
    }
    step(start)
  }
  for (const type of ['touchstart', 'wheel']) list.addEventListener(type, () => cancelAnimationFrame(glide), {passive: true})
  // Each line is set large and drawn small until its turn; its full height tells the stylesheet how much room to close up.
  const sizes = new ResizeObserver(entries => { for (const {target} of entries) target.style.setProperty('--h', `${target.offsetHeight}px`) })
  for (const item of list.querySelectorAll('li')) sizes.observe(item)
  // Switching the language changes every line's height, so the current line is found again.
  for (const button of langs) button.addEventListener('click', () => { if (items[active]) follow(items[active], false) })
  // A longer line is set a little smaller, so that it holds one row instead of breaking inside a word.
  if (!sheet.classList.contains('is-static')) {
    for (const ja of list.querySelectorAll('.gift-ja')) ja.style.setProperty('--fit', `${Math.min(8.2, Math.max(7.6, 84 / [...ja.textContent].length))}cqw`)
  }
  const update = () => {
    const time = audio.currentTime
    let index = -1
    for (let i = 0; i < times.length; i++) { if (times[i] <= time + 0.15) index = i; else break }
    showLine(index, true)
    now.textContent = mmss(time)
    if (audio.duration && !dragging) {
      seek.value = String(Math.round(time / audio.duration * 1000))
      seek.style.setProperty('--played', `${time / audio.duration * 100}%`)
    }
  }
  const reflect = () => {
    toggle.setAttribute('aria-pressed', String(!audio.paused))
    toggle.setAttribute('aria-label', audio.paused ? '播放' : '暂停')
    sheet.classList.toggle('is-playing', !audio.paused)
  }
  audio.addEventListener('timeupdate', update)
  audio.addEventListener('play', reflect)
  audio.addEventListener('pause', reflect)
  audio.addEventListener('ended', () => { reflect(); showLine(-1, false); list.scrollTo({top: 0, behavior: 'instant'}) })
  audio.addEventListener('loadedmetadata', () => { total.textContent = mmss(audio.duration) })
  audio.addEventListener('durationchange', () => { total.textContent = mmss(audio.duration) })
  toggle.addEventListener('click', () => { if (audio.paused) audio.play().catch(() => {}); else audio.pause() })
  seek.addEventListener('input', () => {
    dragging = true
    if (audio.duration) { audio.currentTime = seek.value / 1000 * audio.duration; update() }
  })
  seek.addEventListener('change', () => { dragging = false })
  // Tapping a lyric line jumps to it.
  list.addEventListener('click', event => {
    const item = event.target.closest('li')
    if (item && item.dataset.t !== undefined && audio.readyState > 0) { audio.currentTime = Number(item.dataset.t); update() }
  })

  // The player is the whole screen, so it sits on the page itself. Opening it is a small ceremony: the screen
  // closes over from the play button, the record comes out large and starts turning, the snow falls, and then the
  // record settles into its corner as the words and controls rise.
  document.body.append(sheet)
  const disc = sheet.querySelector('.gift-disc')
  const home = sheet.querySelector('.gift-disc-home')
  for (const [i, flake] of [...sheet.querySelectorAll('.gift-snow i')].entries()) {
    flake.style.left = `${(i * 61) % 100}%`
    flake.style.animationDelay = `${-((i * 1.7) % 9)}s`
    flake.style.animationDuration = `${7 + (i % 5) * 1.3}s`
    flake.style.scale = String(.5 + (i % 4) * .22)
  }
  let settle = 0
  let closing = 0
  const fit = () => {
    sheet.style.top = `${scrollY}px`
    sheet.style.height = `${innerHeight}px`
  }
  // Where the record waits during the opening: large, in the middle, measured from its corner.
  const centre = () => {
    const box = sheet.getBoundingClientRect()
    const spot = home.getBoundingClientRect()
    const size = box.width * .74
    disc.style.setProperty('--x', `${(box.width - size) / 2 - (spot.left - box.left)}px`)
    disc.style.setProperty('--y', `${box.height * .42 - size / 2 - (spot.top - box.top)}px`)
    disc.style.setProperty('--s', String(spot.width / size))
    disc.style.left = `${spot.left - box.left}px`
    disc.style.top = `${spot.top - box.top}px`
    disc.style.width = disc.style.height = `${size}px`
    // There is one title: it waits under the record, centred and large, and travels to its corner with it.
    let top = box.height * .42 + box.width * .46
    for (const [part, grow] of [[sheet.querySelector('.gift-now strong'), 2.4], [sheet.querySelector('.gift-now span'), 1.25]]) {
      part.style.setProperty('--x', `${(box.width - part.offsetWidth * grow) / 2 - part.offsetLeft}px`)
      part.style.setProperty('--y', `${top - part.offsetTop}px`)
      part.style.setProperty('--s', String(grow))
      top += part.offsetHeight * grow + box.width * .016
    }
  }
  const endIntro = () => {
    clearTimeout(settle)
    if (!sheet.classList.contains('is-intro')) return
    sheet.classList.remove('is-intro')
    const item = items[active]
    if (item) follow(item, false)
    else list.scrollTop = 0
  }
  const setOpen = isOpen => {
    clearTimeout(settle)
    clearTimeout(closing)
    sheet.setAttribute('aria-hidden', String(!isOpen))
    gift.classList.toggle('is-sheet-open', isOpen)
    document.documentElement.classList.toggle('poll-locked', isOpen)
    if (isOpen) {
      fit()
      const from = open.getBoundingClientRect()
      sheet.style.setProperty('--from-x', `${from.left + from.width / 2}px`)
      sheet.style.setProperty('--from-y', `${from.top + from.height / 2}px`)
      sheet.classList.toggle('is-intro', !reducedQuery.matches)
      centre()
      void sheet.offsetWidth
      sheet.classList.add('is-open')
      if (!reducedQuery.matches) settle = setTimeout(endIntro, 2800)
      sheet.querySelector('[data-gift-close]').focus({preventScroll: true})
    } else {
      sheet.classList.remove('is-open')
      closing = setTimeout(() => sheet.classList.remove('is-intro'), 600)
      audio.pause()
      open.focus({preventScroll: true})
    }
  }
  // The tap that opens the sheet also starts the song: iPhone only allows sound that a tap started.
  open.addEventListener('click', () => { setOpen(true); if (audio.paused) audio.play().catch(() => {}) })
  sheet.querySelector('[data-gift-close]').addEventListener('click', () => setOpen(false))
  // A tap during the opening skips straight to the words.
  sheet.addEventListener('click', event => { if (sheet.classList.contains('is-intro') && !event.target.closest('button, a, input')) endIntro() })
  addEventListener('resize', () => { if (sheet.classList.contains('is-open')) fit() })
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && sheet.classList.contains('is-open')) setOpen(false) })
}

// Phones show a strip of the previous page behind the status bar. As a page reaches the top, its own colour is
// carried up over that strip, while it is still moving: waiting for it to stop let the old colour flash first.
{
  const pages = [...document.querySelectorAll('.cover, .travel, .jb-page, .trip-section, .chapter, .fb-step')]
  const colourOf = element => {
    for (let node = element; node; node = node.parentElement) {
      const colour = getComputedStyle(node).backgroundColor
      if (colour !== 'rgba(0, 0, 0, 0)' && colour !== 'transparent') return colour
    }
    return ''
  }
  const colours = new Map(pages.map(page => [page, colourOf(page)]))
  const filled = new Set()
  const fill = () => {
    for (const page of pages) {
      // The map comes to rest a little below the section top, hence the allowance above the screen edge.
      const {top, height} = page.getBoundingClientRect()
      const arrived = height > 0 && top > -80 && top < 56
      if (arrived === filled.has(page)) continue
      // The form's chapter changes colour once it is submitted, so its colour is read afresh.
      page.style.boxShadow = arrived ? `0 -120px 0 ${page.matches('.fb') ? colourOf(page) : colours.get(page)}` : ''
      filled[arrived ? 'add' : 'delete'](page)
    }
  }
  addEventListener('scroll', fill, {passive: true})
  addEventListener('scrollend', fill, {passive: true})
  fill()
}
