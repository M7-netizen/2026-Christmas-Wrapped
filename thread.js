// A refresh stays on the page it was made from (asked for by the user on 2026-12-25).
const KEEP_PLACE = true
const placeKey = 'keep-place'
if (KEEP_PLACE) {
  let waiting = 0
  const remember = () => { waiting = 0; try { sessionStorage.setItem(placeKey, String(Math.round(window.scrollY))) } catch {} }
  // Start only once any restoring is done, so an early scroll event cannot overwrite the saved place.
  window.addEventListener('load', () => setTimeout(() => {
    window.addEventListener('scroll', () => { waiting ||= setTimeout(remember, 150) }, {passive: true})
    window.addEventListener('pagehide', remember)
  }, 800), {once: true})
}

if (performance.getEntriesByType('navigation')[0]?.type === 'reload') {
  const previousRestoration = history.scrollRestoration
  history.scrollRestoration = 'manual'
  if (location.hash) history.replaceState(history.state, '', location.pathname + location.search)

  let place = 0
  try { if (KEEP_PLACE) place = Number(sessionStorage.getItem(placeKey)) || 0 } catch {}
  const show = () => window.scrollTo({top: place, left: 0, behavior: 'instant'})
  show()
  window.addEventListener('pageshow', () => {
    requestAnimationFrame(() => {
      show()
      history.scrollRestoration = previousRestoration
    })
  }, {once: true})
  // The later chapters are laid out after this script runs, so the place is set once more when all is in.
  if (place) {
    window.addEventListener('load', () => setTimeout(show, 300), {once: true})
    // Once more when the finished report has been drawn, unless the reader has already taken over.
    let touched = false
    window.addEventListener('touchstart', () => { touched = true }, {passive: true, once: true})
    window.addEventListener('place-again', () => { if (!touched) requestAnimationFrame(show) }, {once: true})
  }
}

const recap = document.querySelector('.recap')
// The canvas only spans the cover and the trips; later chapters draw their own line segments.
const part = recap.querySelector('.story-part')
const canvas = part.querySelector('.story-thread')
let context = canvas.getContext('2d')
// The line is painted on a stack of screen-sized canvases: one canvas for the whole height would be
// shrunk to fit the phone's canvas limit, leaving the line blurred and partly unpainted.
const TILE = 900
const tiles = [canvas]
const cover = recap.querySelector('.cover')
const tree = recap.querySelector('.cover-tree')
const coverLetter = tree.querySelector('.cover-letter')
const coverDuo = tree.querySelector('.cover-duo-art')
const dogTree = recap.querySelector('.cover-dog-tree')
const dogHead = tree.querySelector('.cover-dog-head')
const dogCape = tree.querySelector('.cover-dog-cape')
const coverFooter = recap.querySelector('.cover-footer')
const greetingPreview = recap.querySelector('.greeting-preview')
const travel = recap.querySelector('.travel')
const johorBahru = part.querySelector('.jb-page')
const tripSection = recap.querySelector('.trip-section')
const trips = [...tripSection.querySelectorAll('.trip')]

// The canvas lights are ready at once, but the cover line art comes from three large mask images.
// The cover opens in three beats: the text rises while the light strand draws itself down the tree,
// bulbs lighting as the strand reaches them; the bulbs then twinkle until the line art fades in.
let coverLoading = false
let twinkleFrame = 0
let strandDraw = null
const easeInOut = progress => -(Math.cos(Math.PI * progress) - 1) / 2
const clamp01 = value => Math.min(1, Math.max(0, value))
function bezierPoint([start, first, second, end], t) {
  const s = 1 - t
  return start.map((value, axis) => (
    value * s ** 3 + first[axis] * 3 * s ** 2 * t + second[axis] * 3 * s * t ** 2 + end[axis] * t ** 3
  ))
}
function bezierLength(segment, until = 1) {
  let length = 0
  let previous = segment[0]
  for (let step = 1; step <= 32; step++) {
    const point = bezierPoint(segment, until * step / 32)
    length += Math.hypot(point[0] - previous[0], point[1] - previous[1])
    previous = point
  }
  return length
}
function twinkle(time) {
  drawThread(time)
  // Keep animating while the strand draws or the bulbs wait for the art, then leave the final frame.
  twinkleFrame = coverLoading || time < strandDraw.end ? requestAnimationFrame(twinkle) : 0
  if (!twinkleFrame) drawThread()
}
function holdCoverUntilMasksLoad() {
  const masks = ['media/cover-duo-lights.png', 'media/cover-duo-character-ink.png', 'media/cover-duo-dog-teeth.png']
  const pending = new Set(masks.map(path => new URL(path, location.href).href))
  const settle = entries => { for (const entry of entries) pending.delete(entry.name) }
  settle(performance.getEntriesByType('resource'))
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
  if ((!pending.size && reducedMotion) || !('PerformanceObserver' in window)) {
    recap.classList.remove('is-cover-loading')
    return
  }
  recap.classList.add('is-cover-loading')
  coverLoading = true
  if (context && !reducedMotion) {
    // The strand waits for the art: drawn first, it would lie on top of a still-faint drawing.
    strandDraw = {start: 1e12, end: 1e12 + 1900}
    twinkleFrame = requestAnimationFrame(twinkle)
  }
  let watcher
  let revealed = false
  // The art fades in together with the strand drawing itself; if the masks are late, the bulbs twinkle until they arrive.
  const openingBeat = 350
  const reveal = () => {
    if (revealed) return
    const wait = openingBeat - performance.now()
    if (wait > 0) {
      setTimeout(reveal, wait)
      return
    }
    revealed = true
    clearTimeout(fallback)
    watcher?.disconnect()
    // Give the browser two frames to decode the masks before the fade starts.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      coverLoading = false
      recap.classList.remove('is-cover-loading')
      // Now the art is coming in (.6s in site.css); the strand starts once it is nearly solid.
      if (strandDraw) {
        const start = performance.now() + 500
        strandDraw = {start, end: start + 1900}
        if (!twinkleFrame) twinkleFrame = requestAnimationFrame(twinkle)
      } else if (context) drawThread()
    }))
  }
  const fallback = setTimeout(reveal, 6000)
  if (!pending.size) {
    reveal()
    return
  }
  watcher = new PerformanceObserver(list => {
    settle(list.getEntries())
    if (!pending.size) reveal()
  })
  watcher.observe({type: 'resource', buffered: true})
}
if (coverDuo) holdCoverUntilMasksLoad()

function drawStar(x, y, size, tilt, color, outline = false) {
  context.save()
  context.translate(x, y)
  context.rotate(tilt)
  context.beginPath()
  context.moveTo(0, -size)
  for (let point = 1; point < 10; point++) {
    const angle = point * Math.PI / 5 - Math.PI / 2
    const radius = point % 2 ? size * .45 : size
    context.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius)
  }
  context.closePath()
  if (outline) {
    context.lineWidth = Math.max(1.35, size * .16)
    context.lineJoin = 'round'
    context.strokeStyle = color
    context.stroke()
  } else {
    context.fillStyle = color
    context.fill()
  }
  context.restore()
}

function drawDogGarland(point) {
  context.bezierCurveTo(...point(.550, .489), ...point(.435, .512), ...point(.379, .478))
  context.bezierCurveTo(...point(.342, .488), ...point(.444, .576), ...point(.648, .548))
  context.bezierCurveTo(...point(.695, .544), ...point(.715, .59), ...point(.667, .621))
  context.bezierCurveTo(...point(.594, .668), ...point(.389, .711), ...point(.306, .662))
  context.bezierCurveTo(...point(.263, .653), ...point(.285, .744), ...point(.356, .765))
  context.bezierCurveTo(...point(.502, .823), ...point(.659, .826), ...point(.736, .775))
}

function drawDuoLights(strands, width, colors, now, drawn) {
  const bulbs = [
    [0, .25, '--cream'], [0, .62, '--gold'], [1, .36, '--pink'],
    [1, .72, '--cream'], [2, .29, '--gold'], [2, .59, '--pink'], [2, .84, '--cream']
  ]
  const radius = Math.max(2.2, width * .0078)
  // Once the strand is drawn, the bulbs ease into a twinkle until the art arrives.
  const twinkleWeight = coverLoading && strandDraw ? clamp01((now - strandDraw.end) / 700) : 0
  for (const [index, [segment, t, color]] of bulbs.entries()) {
    const strand = strands[segment]
    const [x, y] = bezierPoint(strand, t)
    // Each bulb lights softly as the drawing strand passes it.
    let alongStrand = bezierLength(strand, t)
    for (let before = 0; before < segment; before++) alongStrand += bezierLength(strands[before])
    const lit = clamp01((drawn - alongStrand) / (width * .07))
    if (!lit) continue
    const glow = .25 + .75 * (.5 + .5 * Math.sin(now / 190 - index * .9))
    const direction = index % 2 ? 1 : -1
    context.globalAlpha = lit
    context.strokeStyle = colors.getPropertyValue('--gold')
    context.lineWidth = Math.max(1.3, width * .0038)
    context.beginPath()
    context.moveTo(x, y)
    context.lineTo(x + direction * radius * 1.75, y + radius)
    context.stroke()
    context.fillStyle = colors.getPropertyValue(color)
    context.globalAlpha = lit * (1 - twinkleWeight * (1 - glow))
    context.beginPath()
    context.arc(x + direction * radius * 2.15, y + radius * 1.2, radius, 0, 2 * Math.PI)
    context.fill()
    context.globalAlpha = 1
  }
}

function drawDogLights(point, garlandPoint, width, colors, letterPreview) {
  const gold = colors.getPropertyValue('--gold')
  const topper = point(.5, letterPreview ? .014 : .044)
  const head = point(.5, letterPreview ? .068 : .108)
  context.lineWidth = Math.max(1.3, width * .0038)
  context.strokeStyle = gold
  context.beginPath()
  context.moveTo(topper[0], topper[1] + width * .026)
  context.lineTo(...head)
  context.stroke()
  drawStar(...topper, width * .047, -.08, gold)

  const bulbs = [
    [.505,.489,'--cream'], [.413,.522,'--pink'], [.529,.552,'--gold'],
    [.580,.658,'--orange'], [.423,.684,'--cream'], [.475,.800,'--pink'],
    [.619,.810,'--gold'], [.699,.793,'--cream']
  ]
  for (const [left, down, color] of bulbs) {
    const [x, y] = garlandPoint(left, down)
    const radius = Math.max(2.3, width * .0085)
    context.beginPath()
    context.moveTo(x, y)
    context.lineTo(x, y + radius * 1.55)
    context.stroke()
    context.beginPath()
    context.arc(x, y + radius * 2.15, radius, 0, Math.PI * 2)
    context.fillStyle = colors.getPropertyValue(color)
    context.fill()
  }
}

function drawThread(time) {
  const {width, height} = part.getBoundingClientRect()
  const scale = Math.min(window.devicePixelRatio || 1, 2)
  const count = Math.max(1, Math.ceil(height / TILE))
  while (tiles.length < count) tiles.push(tiles.at(-1).parentNode.insertBefore(canvas.cloneNode(), tiles.at(-1).nextSibling))
  while (tiles.length > count) tiles.pop().remove()
  // While the cover is still animating only the screens it touches need repainting.
  const painted = time === undefined ? count : Math.min(count, 2)
  for (let index = 0; index < painted; index++) {
    const tile = tiles[index]
    const offset = index * TILE
    const tall = Math.min(TILE, height - offset)
    tile.style.top = `${offset}px`
    tile.style.height = `${tall}px`
    tile.width = Math.round(width * scale)
    tile.height = Math.round(tall * scale)
    context = tile.getContext('2d')
    context.setTransform(scale, 0, 0, scale, 0, -offset * scale)
    paintThread(time)
  }
}

function paintThread(time) {
  const now = time ?? performance.now()
  const frame = part.getBoundingClientRect()
  const {width, height, top} = frame

  const treeFrame = tree.getBoundingClientRect()
  const treeTop = treeFrame.top - top
  const treeHeight = treeFrame.height
  const coverEnd = cover.getBoundingClientRect().bottom - top
  const travelFrame = travel.getBoundingClientRect()
  const travelStart = travelFrame.top - top
  const travelEnd = travelFrame.bottom - top
  const travelHeight = travelFrame.height
  // The opening pages end here, where the line turns into the trips.
  const openingEnd = johorBahru ? johorBahru.getBoundingClientRect().bottom - top : travelEnd
  const coverFooterStart = coverLetter ? travelStart : coverDuo || dogHead || greetingPreview ? coverEnd : coverFooter.getBoundingClientRect().top - top
  const centers = trips.map(trip => trip.getBoundingClientRect().top - top + width * .085)
  const firstStop = centers[0] ?? travelEnd
  const lastStop = centers.at(-1) ?? travelEnd
  const tripEnd = tripSection.getBoundingClientRect().bottom - top
  const x = portion => width * portion
  const y = portion => treeTop + treeHeight * portion
  const routeY = portion => travelStart + travelHeight * portion
  const localPoint = (bounds, left, down) => [
    bounds.left - frame.left + bounds.width * left,
    bounds.top - top + bounds.height * down
  ]
  const duoFrame = coverDuo?.getBoundingClientRect()
  const duoPoint = duoFrame && ((left, down) => localPoint(duoFrame, left, down))
  const duoStrands = duoPoint && [
    [duoPoint(.499, .413), duoPoint(.60, .430), duoPoint(.582, .491), duoPoint(.418, .515)],
    [duoPoint(.418, .515), duoPoint(.393, .525), duoPoint(.472, .550), duoPoint(.565, .553)],
    [duoPoint(.565, .553), duoPoint(.60, .635), duoPoint(.505, .679), duoPoint(.387, .682)]
  ]
  const dogFrame = dogTree?.getBoundingClientRect()
  const dogHeadFrame = dogHead?.getBoundingClientRect()
  const dogCapeFrame = dogCape?.getBoundingClientRect()
  // Match the two cover masks, which meet at 39% and crop at 77.5% of the source.
  const dogPoint = dogFrame && (dogHeadFrame
    ? (left, down) => down < .39
      ? localPoint(dogHeadFrame, left, down / .39)
      : localPoint(dogCapeFrame, left, (down - .39) / .385)
    : (left, down) => localPoint(dogFrame, left, down))
  const garlandPoint = coverLetter ? dogPoint : (left, down) => {
    // Keep the bottom loop above the continue control.
    const lowerLoopLift = Math.max(0, down - .69) * .25
    return dogPoint(left, down - .053 - lowerLoopLift)
  }

  const colors = getComputedStyle(recap)
  const cream = colors.getPropertyValue('--cream')
  const gold = colors.getPropertyValue('--gold')
  const pink = colors.getPropertyValue('--pink')
  const routeColor = context.createLinearGradient(0, 0, 0, height)
  const coverLineColor = dogPoint || duoStrands ? gold : cream
  routeColor.addColorStop(0, coverLineColor)
  routeColor.addColorStop((coverFooterStart - width * (duoStrands ? .08 : .035)) / height, coverLineColor)
  routeColor.addColorStop((coverFooterStart + width * (duoStrands ? .04 : .02)) / height, colors.getPropertyValue('--orange'))
  routeColor.addColorStop((coverFooterStart + width * (duoStrands ? .18 : .10)) / height, '#c74119')
  routeColor.addColorStop((openingEnd - width * .07) / height, '#c74119')
  routeColor.addColorStop((openingEnd + width * .035) / height, gold)
  // Hand over to the next chapter in its rust-red, so the line keeps its colour across the seam.
  routeColor.addColorStop(Math.min(1, (tripEnd - width * .09) / height), gold)
  routeColor.addColorStop(1, '#c74119')

  // How much of the strand to draw: everything, unless the cover is still drawing it in.
  let drawn = Infinity
  context.beginPath()
  if (duoStrands) {
    const tailHandle = duoPoint(.385, .883)
    const tailEnd = duoPoint(.628, .897)
    // Carry both endpoint directions through the curve across the section boundary.
    const sweepX = x(.99)
    const tailSlope = (tailEnd[1] - tailHandle[1]) / Math.max(1, tailEnd[0] - tailHandle[0])
    const sweepY = tailEnd[1] + (sweepX - tailEnd[0]) * tailSlope
    const coverSegments = [
      ...duoStrands,
      [duoStrands[2][3], duoPoint(.374, .695), duoPoint(.365, .748), duoPoint(.410, .789)],
      [duoPoint(.410, .789), duoPoint(.452, .829), tailHandle, tailEnd],
      [tailEnd, [sweepX, sweepY], [x(.804), routeY(.154)], [x(.82), routeY(.23)]]
    ]
    context.moveTo(...coverSegments[0][0])
    for (const [, firstControl, secondControl, end] of coverSegments) {
      context.bezierCurveTo(...firstControl, ...secondControl, ...end)
    }
    if (strandDraw && now < strandDraw.end) {
      const coverLength = coverSegments.reduce((sum, segment) => sum + bezierLength(segment), 0)
      drawn = coverLength * easeInOut(clamp01((now - strandDraw.start) / (strandDraw.end - strandDraw.start)))
    }
  } else if (dogPoint) {
    const shoulder = garlandPoint(.602, .451)
    if (coverLetter) {
      const letter = localPoint(coverLetter.getBoundingClientRect(), .687, .723)
      context.moveTo(...letter)
      context.bezierCurveTo(x(.86), letter[1] + width * .025, x(.93), coverEnd - width * .18, x(.905), coverEnd)
      context.bezierCurveTo(x(.87), coverEnd + (travelStart - coverEnd) * .31, x(.97), shoulder[1] - width * .22, ...shoulder)
    } else {
      context.moveTo(...shoulder)
    }
    drawDogGarland(garlandPoint)
    if (coverLetter) {
      context.bezierCurveTo(...garlandPoint(.858, .697), x(.94), travelStart - width * .20, x(.91), travelStart)
    } else {
      const [, garlandEndY] = garlandPoint(.736, .775)
      context.bezierCurveTo(x(.95), garlandEndY - width * .025, x(.97), coverEnd - width * .035, x(.91), coverEnd)
    }
  } else {
    context.moveTo(x(.56), y(.12))
    context.bezierCurveTo(x(.57), y(.18), x(.43), y(.20), x(.43), y(.248))
    context.bezierCurveTo(x(.43), y(.290), x(.61), y(.238), x(.625), y(.296))
    context.bezierCurveTo(x(.641), y(.36), x(.324), y(.369), x(.32), y(.416))
    context.bezierCurveTo(x(.316), y(.47), x(.72), y(.405), x(.73), y(.466))
    context.bezierCurveTo(x(.75), y(.545), x(.224), y(.534), x(.222), y(.603))
    context.bezierCurveTo(x(.219), y(.677), x(.79), y(.575), x(.803), y(.645))
    context.bezierCurveTo(x(.823), y(.731), x(.12), y(.764), x(.13), y(.838))
    context.bezierCurveTo(x(.135), y(.90), x(.69), y(.803), x(.836), y(.873))
    context.bezierCurveTo(x(.945), y(.927), x(.94), coverEnd - width * .16, x(.91), coverEnd)
  }
  if (greetingPreview && !coverLetter) {
    const greetingHeight = travelStart - coverEnd
    context.bezierCurveTo(x(.85), coverEnd + greetingHeight * .25, x(.98), travelStart - greetingHeight * .30, x(.91), travelStart)
  }
  if (!duoStrands) {
    context.bezierCurveTo(x(.89), routeY(.12), x(.78), routeY(.09), x(.82), routeY(.23))
  }
  context.bezierCurveTo(x(.86), routeY(.42), x(.96), routeY(.38), x(.89), routeY(.58))
  context.bezierCurveTo(x(.82), routeY(.69), x(.68), routeY(.79), x(.76), routeY(.85))
  if (johorBahru) {
    // Stay in the right margin down the Johor Bahru page, clear of its text.
    const down = portion => travelEnd + (openingEnd - travelEnd) * portion
    context.bezierCurveTo(x(.91), routeY(.93), x(.90), travelEnd - width * .10, x(.88), travelEnd)
    context.bezierCurveTo(x(.86), travelEnd + width * .10, x(.95), down(.42), x(.93), down(.66))
    context.bezierCurveTo(x(.91), down(.89), x(.72), openingEnd - width * .01, x(.49), openingEnd)
  } else {
    context.bezierCurveTo(x(.91), routeY(.96), x(.68), travelEnd - width * .04, x(.49), travelEnd)
  }
  context.bezierCurveTo(x(.26), openingEnd + width * .045, x(.115), openingEnd + width * .075, x(.115), openingEnd + width * .22)
  context.lineTo(x(.115), firstStop)
  context.lineTo(x(.115), lastStop)
  const lastTrip = trips.at(-1)
  const tripListEnd = lastTrip ? lastTrip.getBoundingClientRect().bottom - top : tripEnd - width * .14
  context.lineTo(x(.115), Math.max(tripListEnd, tripEnd - width * .34))
  // Arrive vertically at 79% so the next chapter's line starts from the same point.
  context.bezierCurveTo(x(.115), tripEnd - width * .13, x(.79), tripEnd - width * .20, x(.79), tripEnd)
  context.lineWidth = Math.max(3, width * .0095)
  context.lineCap = 'round'
  context.strokeStyle = routeColor
  if (drawn !== Infinity) context.setLineDash([drawn, 1e7])
  if (drawn > 0) context.stroke()
  context.setLineDash([])

  const ornament = (cx, cy, radius, color) => {
    context.beginPath()
    context.arc(x(cx), cy, Math.max(4, x(radius)), 0, Math.PI * 2)
    context.fillStyle = color
    context.fill()
  }

  if (duoStrands) {
    drawDuoLights(duoStrands, width, colors, now, drawn)
  } else if (dogPoint) {
    drawDogLights(dogPoint, garlandPoint, width, colors, Boolean(coverLetter))
  } else {
    drawStar(x(.29), y(.355), x(.028), -.20, cream, true)
    drawStar(x(.718), y(.343), x(.016), .12, gold)
    drawStar(x(.52), y(.472), x(.014), .22, pink)
    drawStar(x(.683), y(.564), x(.029), .11, cream, true)
    drawStar(x(.265), y(.708), x(.020), -.16, gold)
    drawStar(x(.56), y(.777), x(.024), -.22, cream, true)
    drawStar(x(.806), y(.765), x(.015), .24, pink)
  }
  for (const [index, stop] of centers.entries()) {
    ornament(.115, stop, .015, getComputedStyle(trips[index]).getPropertyValue('--trip-color'))
  }
}

function prepareCoverGlide(link) {
  const heading = document.getElementById('year-in-travel')
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  let glideFrame = 0
  let liftFrame = 0

  function interruptGlide() {
    cancelAnimationFrame(glideFrame)
    glideFrame = 0
    document.documentElement.style.scrollSnapType = ''
  }

  function glideTo(destination, duration, ease, arrive) {
    const origin = window.scrollY
    const started = performance.now()
    document.documentElement.style.scrollSnapType = 'none'
    function glide(now) {
      const progress = Math.min(1, (now - started) / duration)
      window.scrollTo({top: origin + (destination - origin) * ease(progress), behavior: 'instant'})
      if (progress < 1) {
        glideFrame = requestAnimationFrame(glide)
      } else {
        glideFrame = 0
        document.documentElement.style.scrollSnapType = ''
        arrive?.()
      }
    }
    glideFrame = requestAnimationFrame(glide)
  }

  function updateLift() {
    liftFrame = 0
    const distance = Math.max(1, Math.min(window.innerHeight * .35, 280))
    const remaining = Math.min(1, Math.max(0, travel.getBoundingClientRect().top / distance))
    travel.style.setProperty('--travel-entry-offset', `${18 * remaining ** 3}px`)
  }

  link.addEventListener('click', event => {
    if (reducedMotion.matches || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    interruptGlide()
    const destination = window.scrollY + travel.getBoundingClientRect().top + heading.offsetTop
    const duration = Math.min(1240, Math.max(720, Math.abs(destination - window.scrollY) + 240))
    if (location.hash !== link.hash) history.pushState(null, '', link.hash)
    glideTo(destination, duration, progress => 1 - (1 - progress) ** 4 * (1 + 4 * progress), () => {
      heading.tabIndex = -1
      heading.focus({preventScroll: true})
    })
  })

  window.addEventListener('scroll', () => {
    if (!reducedMotion.matches && !liftFrame) liftFrame = requestAnimationFrame(updateLift)
  }, {passive: true})
  window.addEventListener('touchstart', interruptGlide, {passive: true})
  window.addEventListener('wheel', interruptGlide, {passive: true})
  window.addEventListener('keydown', interruptGlide)
  window.addEventListener('popstate', interruptGlide)
  reducedMotion.addEventListener('change', interruptGlide)
  if (!reducedMotion.matches) updateLift()
}

if (context) {
  const observer = new ResizeObserver(() => drawThread())
  for (const element of [part, cover, tree, coverFooter, travel, tripSection]) observer.observe(element)
  if (johorBahru) observer.observe(johorBahru)
  if (dogTree) observer.observe(dogTree)
  if (coverLetter) observer.observe(coverLetter)
  if (coverDuo) observer.observe(coverDuo)
  if (greetingPreview) observer.observe(greetingPreview)
}

if (coverDuo) prepareCoverGlide(cover.querySelector('.continue'))

if (greetingPreview && 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const revealAt = .88
  greetingPreview.classList.add('is-waiting')
  const arrival = new IntersectionObserver(([entry]) => {
    if (entry.intersectionRatio < revealAt) return
    greetingPreview.classList.replace('is-waiting', 'has-arrived')
    arrival.disconnect()
  }, {threshold:revealAt})
  arrival.observe(greetingPreview)
}
