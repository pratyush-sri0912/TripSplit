
import './style.css'
import { supabase } from './services/supabase.js'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import Chart from 'chart.js/auto'

const app = document.querySelector('#app')

let isSignup = false
let currentUser = null
let tripsCache = []
let activeView = 'overview'
let activeTrip = null
let routeStops = []
let routeMap = null
let routeLayers = []
let routeDistanceKm = 0
let routeDurationMinutes = 0
let routeInfoControl = null


const photos = [
  'https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=1200&q=85',
  'https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=1200&q=85',
  'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1200&q=85',
  'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1200&q=85'
]

// --------------------------------------------------
// COMMON HELPERS
// --------------------------------------------------

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character])
}

function brand() {
  return `<a class="brand" href="#" aria-label="TripSplit home">
    <span class="brand-mark">T</span>
    <span>trip<span class="brand-accent">split</span></span>
  </a>`
}

function initials(name) {
  return String(name || 'T')
    .split(/\s+/)
    .slice(0, 2)
    .map(x => x[0])
    .join('')
    .toUpperCase()
}

function formatDate(date) {
  if (!date) return 'Date not set'

  return new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  })
}

function showToast(message) {
  let toast = document.querySelector('.toast')

  if (!toast) {
    toast = document.createElement('div')
    toast.className = 'toast'
    document.body.appendChild(toast)
  }

  toast.textContent = message
  toast.classList.add('show')

  clearTimeout(showToast.timer)

  showToast.timer = setTimeout(() => {
    toast.classList.remove('show')
  }, 3200)
}

// --------------------------------------------------
// AUTHENTICATION
// --------------------------------------------------

function renderAuth() {
  app.innerHTML = `
    <main class="auth-shell">
      <section class="auth-visual">
        <div class="auth-visual-top">
          ${brand()}
          <span class="auth-kicker">TRAVEL BETTER TOGETHER</span>
        </div>

        <div class="auth-visual-copy">
          <span class="eyebrow light">LESS PLANNING. MORE WANDERING.</span>
          <h1>Your people.<br>Your places.<br><em>One great trip.</em></h1>
          <p>Bring the group together, map the moments and let TripSplit handle the money.</p>
        </div>

        <div class="auth-visual-bottom">
          <span>01 — PLAN TOGETHER</span>
          <span>02 — GO FURTHER</span>
          <span>03 — SPLIT FAIRLY</span>
        </div>
      </section>

      <section class="auth-panel">
        <div class="auth-panel-inner">
          ${brand()}

          <span class="eyebrow">${isSignup ? 'START YOUR NEXT CHAPTER' : 'WELCOME BACK'}</span>

          <h2>${isSignup ? 'Create your account' : 'Your next adventure awaits.'}</h2>

          <p class="muted">
            ${isSignup
              ? 'Set up your account and start planning with your crew.'
              : 'Sign in to pick up where your plans left off.'}
          </p>

          <form id="auth-form" class="form-stack">
            ${isSignup ? `
              <label>Your name
                <input name="name" placeholder="Alex Morgan" autocomplete="name" required>
              </label>
            ` : ''}

            <label>Email address
              <input name="email" type="email" placeholder="you@example.com" autocomplete="email" required>
            </label>

            <label>Password
              <input name="password" type="password" placeholder="At least 6 characters"
                minlength="6"
                autocomplete="${isSignup ? 'new-password' : 'current-password'}"
                required>
            </label>

            <p id="auth-error" class="form-error" aria-live="polite"></p>

            <button class="button button-primary button-wide" type="submit">
              ${isSignup ? 'Create account' : 'Sign in'} <span>↗</span>
            </button>
          </form>

          <p class="auth-switch">
            ${isSignup ? 'Already have an account?' : 'New to TripSplit?'}
            <button id="toggle-auth">${isSignup ? 'Sign in' : 'Create an account'}</button>
          </p>

          <p class="fine-print">
            By continuing, you agree to make room for spontaneous detours.
          </p>
        </div>
      </section>
    </main>
  `

  document.querySelector('#toggle-auth').addEventListener('click', () => {
    isSignup = !isSignup
    renderAuth()
  })

  document.querySelector('#auth-form').addEventListener('submit', handleAuth)
}

async function handleAuth(event) {
  event.preventDefault()

  const form = new FormData(event.target)
  const email = form.get('email').trim()
  const password = form.get('password')
  const button = event.target.querySelector('button[type="submit"]')
  const errorBox = document.querySelector('#auth-error')

  button.disabled = true
  button.textContent = 'Please wait…'
  errorBox.textContent = ''

  try {
    if (isSignup) {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: form.get('name').trim()
          }
        }
      })

      if (error) throw error

      if (!data.session) {
        errorBox.textContent =
          'Account created. Please confirm your email, then sign in.'

        button.disabled = false
        button.innerHTML = 'Create account <span>↗</span>'
        return
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password
      })

      if (error) throw error
    }

    await checkSession()

  } catch (error) {
    errorBox.textContent = error.message
    button.disabled = false
    button.innerHTML = `${isSignup ? 'Create account' : 'Sign in'} <span>↗</span>`
  }
}



async function checkSession() {
  try {
    const { data, error } = await supabase.auth.getSession()
console.log('TRIPSPLIT SESSION CHECK:', {
  error: error?.message || null,
  user: data?.session?.user?.email || null,
  expiresAt: data?.session?.expires_at || null,
  expiryTime: data?.session?.expires_at
    ? new Date(data.session.expires_at * 1000).toLocaleString()
    : null,
  currentTime: new Date().toLocaleString()
})
    if (error) {
      console.error('Session retrieval failed:', error)
      currentUser = null
      renderAuth()
      return
    }

    if (data?.session?.user) {
      currentUser = data.session.user
      await renderDashboard()
    } else {
      currentUser = null
      renderAuth()
    }

  } catch (error) {
    console.error('Unexpected session error:', error)
    currentUser = null
    renderAuth()
  }
}


// --------------------------------------------------
// TRIP DATA
// --------------------------------------------------

async function fetchTrips() {
  const { data, error } = await supabase
    .from('trips')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) throw error

  tripsCache = data || []
  return tripsCache
}

// Fetch a destination photo from its Wikipedia article.
// This searches article pages (namespace 0), not random image-file names.
const destinationImageCache = new Map()

async function getDestinationImage(destination) {
  const place = String(destination || '').trim()
  if (!place) return ''

  const cacheKey = place.toLowerCase()
  if (destinationImageCache.has(cacheKey)) {
    return destinationImageCache.get(cacheKey)
  }

  try {
    const exactUrl =
      `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(place)}&prop=pageimages&piprop=thumbnail&pithumbsize=1400&format=json&origin=*`

    const exactResponse = await fetch(exactUrl)
    if (!exactResponse.ok) throw new Error('Wikipedia image lookup failed')

    const exactData = await exactResponse.json()
    const exactPages = Object.values(exactData.query?.pages || {})
    let imageUrl = exactPages.find(page => page.thumbnail?.source)?.thumbnail?.source || ''

    // If the destination does not have an exact article title, search article
    // titles for the place name and use an article thumbnail.
    if (!imageUrl) {
      const searchUrl =
        `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(place)}&gsrnamespace=0&gsrlimit=8&prop=pageimages&piprop=thumbnail&pithumbsize=1400&format=json&origin=*`

      const searchResponse = await fetch(searchUrl)
      if (!searchResponse.ok) throw new Error('Wikipedia destination search failed')

      const searchData = await searchResponse.json()
      const searchPages = Object.values(searchData.query?.pages || {})
      const normalizedPlace = place.toLowerCase()

      const bestMatch = searchPages.find(page =>
        page.thumbnail?.source &&
        page.title.toLowerCase().includes(normalizedPlace)
      )

      imageUrl =
        bestMatch?.thumbnail?.source ||
        searchPages.find(page => page.thumbnail?.source)?.thumbnail?.source ||
        ''
    }

    destinationImageCache.set(cacheKey, imageUrl)
    return imageUrl
  } catch (error) {
    console.error(`Could not load an image for "${place}":`, error)
    destinationImageCache.set(cacheKey, '')
    return ''
  }
}

async function loadTripCardImages() {
  const cards = document.querySelectorAll('.trip-card')

  await Promise.all([...cards].map(async card => {
    const destination = card.dataset.destination
    const imageUrl = await getDestinationImage(destination)

    if (imageUrl && card.isConnected) {
      card.style.setProperty('--trip-image', `url("${imageUrl}")`)
    }
  }))
}

function tripCard(trip, index) {
  const image = photos[index % photos.length]

  return `
    <button class="trip-card"
      data-trip-id="${escapeHTML(trip.id)}"
      data-destination="${escapeHTML(trip.destination)}"
      style="--trip-image:url('${image}')">

      <div class="trip-photo">
        <span class="trip-chip">
          ${index === 0 ? 'YOUR LATEST TRIP' : 'UPCOMING ADVENTURE'}
        </span>
        <span class="trip-photo-arrow">↗</span>
      </div>

      <div class="trip-card-content">
        <div class="trip-card-meta">
          <span>${escapeHTML(formatDate(trip.start_date))} — ${escapeHTML(formatDate(trip.end_date))}</span>
          <span class="trip-card-dot">●</span>
        </div>

        <h3>${escapeHTML(trip.name)}</h3>

        <p class="trip-route">
          <span>⌖</span>
          ${escapeHTML(trip.origin)}
          <b>→</b>
          ${escapeHTML(trip.destination)}
        </p>

        <div class="trip-card-footer">
          <span>Open trip workspace</span>
          <span class="round-arrow">↗</span>
        </div>
      </div>
    </button>
  `
}

// --------------------------------------------------
// DASHBOARD
// --------------------------------------------------

async function renderDashboard() {
  activeView = 'overview'

  app.innerHTML = `
    <div class="app-loading">
      <span class="loader"></span>
      <p>Getting your travel space ready…</p>
    </div>
  `

  let trips = []
  let loadError = ''

  try {
    trips = await fetchTrips()
  } catch (error) {
    loadError = error.message
  }

  const displayName =
    currentUser?.user_metadata?.full_name ||
    currentUser?.email?.split('@')[0] ||
    'traveller'

  const tripCards = trips.length
    ? trips.map(tripCard).join('')
    : `
      <div class="empty-state">
        <div class="empty-icon">✳</div>
        <h3>Your story starts here.</h3>
        <p>Create a trip and invite your favourite people along.</p>
        <button class="button button-primary" id="empty-create">
          Create your first trip <span>↗</span>
        </button>
      </div>
    `

  app.innerHTML = `
    <div class="dashboard-shell">

      <aside class="sidebar">
        ${brand()}

        <div class="side-label">YOUR SPACE</div>

        <nav class="side-nav">
          <button class="nav-item active" data-view="overview">
            <span>⌂</span> Overview
          </button>

          <button class="nav-item" data-view="trips">
            <span>▣</span> My trips
            <small>${trips.length}</small>
          </button>

          <button class="nav-item" data-view="activity">
            <span>↗</span> Activity
          </button>
        </nav>

        <div class="sidebar-promo">
          <span class="promo-spark">✳</span>
          <h3>Good trips are shared.</h3>
          <p>Make the plan together. Keep the memories forever.</p>
          <button id="sidebar-create">Plan a trip <span>↗</span></button>
        </div>

        <div class="sidebar-profile">
          <div class="profile-avatar">${escapeHTML(initials(displayName))}</div>
          <div>
            <strong>${escapeHTML(displayName)}</strong>
            <small>Trip organiser</small>
          </div>
          <button class="profile-menu" id="logout" title="Sign out">⋯</button>
        </div>
      </aside>

      <main class="dashboard-main">
        <header class="topbar">
          <div class="breadcrumb">
            Workspace <span>/</span> <strong>Overview</strong>
          </div>

          <div class="topbar-right">
            <button class="button button-ghost" id="open-join-modal">
              ＋ Join a trip
            </button>

            <span class="today-label">
              ${new Date().toLocaleDateString('en-US', {
                weekday: 'short',
                month: 'short',
                day: '2-digit'
              }).toUpperCase()}
            </span>

            <span class="topbar-spark">✧</span>
            <div class="top-avatar">${escapeHTML(initials(displayName))}</div>
          </div>
        </header>

        <section class="welcome-hero">
          <div class="welcome-copy">
            <span class="eyebrow"><i></i> YOUR TRAVEL SPACE</span>
            <h1>Every trip starts<br>with a <em>what if.</em></h1>

            <p>
              Bring your people together, plan the journey,<br class="desktop-break">
              and leave the expense calculations to us.
            </p>

            <button class="button button-primary" id="hero-create">
              <span class="plus">＋</span> Create a trip
            </button>
          </div>

          <div class="hero-image">
            <div class="hero-image-overlay"></div>
            <span class="hero-image-label">✦ YOUR NEXT ADVENTURE</span>

            <div class="hero-image-caption">
              <strong>Take the scenic route.</strong>
              <span>There's more to the journey.</span>
            </div>

            <span class="hero-image-coord">
              26.9124° N&nbsp;&nbsp; 75.7873° E
            </span>
          </div>
        </section>

        <section class="stats-row">
          <article class="stat-panel">
            <div class="stat-label">TOTAL TRIPS <span>↗</span></div>
            <strong>${String(trips.length).padStart(2, '0')}</strong>
            <small>Your travel plans</small>
          </article>

          <article class="stat-panel">
            <div class="stat-label">TRIPS PLANNING <span>◷</span></div>
            <strong>${String(trips.length).padStart(2, '0')}</strong>
            <small>Adventures in your space</small>
          </article>

          <article class="stat-panel">
            <div class="stat-label">TRAVEL BUDDIES <span>♧</span></div>
            <strong>${trips.length ? '01' : '00'}</strong>
            <small>People in your trips</small>
          </article>
        </section>

        <section class="collection-section">
          <div class="section-topline">
            <div>
              <span class="eyebrow">YOUR COLLECTION</span>
              <h2>Trips in motion<span>.</span></h2>
            </div>

            <button class="view-all" id="view-all">View all trips ↗</button>
          </div>

          ${
            loadError
              ? `<div class="inline-error">Could not load trips: ${escapeHTML(loadError)}</div>`
              : `<div class="trip-grid">${tripCards}</div>`
          }
        </section>

        <footer class="dashboard-footer">
          <span>TRIPSPLIT © 2026</span>
          <span>MADE FOR THE LONG WAY ROUND ✳</span>
        </footer>
      </main>
    </div>

    <!-- CREATE TRIP MODAL -->
    <div class="modal-backdrop" id="trip-modal" aria-hidden="true">
      <section class="trip-modal" role="dialog" aria-modal="true">
        <button class="modal-x" id="close-modal" aria-label="Close">×</button>

        <span class="eyebrow">SOMETHING GOOD IS ON THE HORIZON</span>
        <h2>Let's make a trip of it.</h2>

        <p class="modal-intro">
          Start with the basics. You can add stops and invite your crew next.
        </p>

        <form id="create-trip-form" class="form-stack">
          <label>Give this trip a name
            <input name="name" placeholder="Rajasthan road trip" required maxlength="80">
          </label>

          <div class="form-two">
            <label>Starting point
              <input name="origin" placeholder="Delhi" required>
            </label>

            <label>Destination
              <input name="destination" placeholder="Udaipur" required>
            </label>
          </div>

          <div class="form-two">
            <label>Start date
              <input name="start_date" type="date" required>
            </label>

            <label>End date
              <input name="end_date" type="date" required>
            </label>
          </div>

          <p id="trip-error" class="form-error" aria-live="polite"></p>

          <button class="button button-primary button-wide" type="submit">
            Create trip <span>↗</span>
          </button>
        </form>
      </section>
    </div>

    <!-- JOIN TRIP MODAL -->
    <div class="modal-backdrop" id="join-modal" aria-hidden="true">
      <section class="trip-modal" role="dialog" aria-modal="true">
        <button class="modal-x" id="close-join-modal" aria-label="Close">×</button>

        <span class="eyebrow">YOUR PEOPLE ARE GOING PLACES</span>
        <h2>Join the adventure.</h2>

        <p class="modal-intro">
          Enter the invitation code shared by your trip organiser.
        </p>

        <form id="join-trip-form" class="form-stack">
          <label>Invitation code
            <input name="invite_code" placeholder="e.g. A1B2C3D4"
              maxlength="8" minlength="8" required autocomplete="off"
              style="text-transform:uppercase">
          </label>

          <p id="join-error" class="form-error" aria-live="polite"></p>

          <button class="button button-primary button-wide" type="submit">
            Join trip <span>↗</span>
          </button>
        </form>
      </section>
    </div>
  `

  // Load destination-specific photos for dashboard trip cards.
  loadTripCardImages()

  document.querySelectorAll('[data-view]').forEach(button => {
    button.addEventListener('click', () => {
      document.querySelectorAll('[data-view]').forEach(item => {
        item.classList.toggle('active', item === button)
      })

      if (button.dataset.view === 'trips') {
        document.querySelector('.collection-section')
          ?.scrollIntoView({ behavior: 'smooth' })
      }

      if (button.dataset.view === 'activity') {
        showToast('Your trip activity feed is coming next.')
      }
    })
  })

  document.querySelectorAll('.trip-card').forEach(button => {
    button.addEventListener('click', () => {
      renderTripWorkspace(button.dataset.tripId)
    })
  })

  document.querySelector('#view-all')?.addEventListener('click', () => {
    document.querySelector('.collection-section')
      ?.scrollIntoView({ behavior: 'smooth' })
  })

  document.querySelector('#empty-create')?.addEventListener('click', openTripModal)
  document.querySelector('#hero-create').addEventListener('click', openTripModal)
  document.querySelector('#sidebar-create').addEventListener('click', openTripModal)
  document.querySelector('#close-modal').addEventListener('click', closeTripModal)

  document.querySelector('#trip-modal').addEventListener('click', event => {
    if (event.target.id === 'trip-modal') closeTripModal()
  })

  document.querySelector('#create-trip-form').addEventListener('submit', createTrip)

  document.querySelector('#open-join-modal').addEventListener('click', openJoinModal)
  document.querySelector('#close-join-modal').addEventListener('click', closeJoinModal)

  document.querySelector('#join-modal').addEventListener('click', event => {
    if (event.target.id === 'join-modal') closeJoinModal()
  })

  document.querySelector('#join-trip-form').addEventListener('submit', joinTrip)

  document.querySelector('#logout').addEventListener('click', async () => {
    const { error } = await supabase.auth.signOut()
    if (error) showToast(error.message)
  })
}

// --------------------------------------------------
// CREATE TRIP
// --------------------------------------------------

function openTripModal() {
  const modal = document.querySelector('#trip-modal')
  modal.classList.add('show')
  modal.setAttribute('aria-hidden', 'false')
  document.body.classList.add('modal-open')
  modal.querySelector('input[name="name"]').focus()
}

function closeTripModal() {
  const modal = document.querySelector('#trip-modal')
  if (!modal) return

  modal.classList.remove('show')
  modal.setAttribute('aria-hidden', 'true')
  document.body.classList.remove('modal-open')
}

async function createTrip(event) {
  event.preventDefault()

  const form = new FormData(event.target)
  const button = event.target.querySelector('button[type="submit"]')
  const errorBox = document.querySelector('#trip-error')

  const start = form.get('start_date')
  const end = form.get('end_date')

  errorBox.textContent = ''

  if (end < start) {
    errorBox.textContent = 'End date cannot be before start date.'
    return
  }

  button.disabled = true
  button.textContent = 'Creating your trip…'

  try {
    const { error } = await supabase.rpc('create_trip', {
      p_name: form.get('name').trim(),
      p_origin: form.get('origin').trim(),
      p_destination: form.get('destination').trim(),
      p_start_date: start,
      p_end_date: end
    })

    if (error) throw error

    closeTripModal()
    showToast('Your trip is ready. Let the good times begin!')
    await renderDashboard()

  } catch (error) {
    errorBox.textContent = error.message

  } finally {
    if (button.isConnected) {
      button.disabled = false
      button.innerHTML = 'Create trip <span>↗</span>'
    }
  }
}

// --------------------------------------------------
// JOIN TRIP
// --------------------------------------------------

function openJoinModal() {
  const modal = document.querySelector('#join-modal')
  if (!modal) return

  modal.classList.add('show')
  modal.setAttribute('aria-hidden', 'false')
  document.body.classList.add('modal-open')
  modal.querySelector('input[name="invite_code"]').focus()
}

function closeJoinModal() {
  const modal = document.querySelector('#join-modal')
  if (!modal) return

  modal.classList.remove('show')
  modal.setAttribute('aria-hidden', 'true')
  document.body.classList.remove('modal-open')
}

async function joinTrip(event) {
  event.preventDefault()

  const form = event.currentTarget
  const code = form.elements.invite_code.value.trim().toUpperCase()
  const button = form.querySelector('button[type="submit"]')
  const errorBox = document.querySelector('#join-error')

  errorBox.textContent = ''

  if (!code) {
    errorBox.textContent = 'Please enter an invitation code.'
    return
  }

  button.disabled = true
  button.textContent = 'Joining trip…'

  try {
    const { data: tripId, error } = await supabase.rpc(
      'join_trip_by_code',
      { p_invite_code: code }
    )

    if (error) throw error

    if (!tripId) {
      throw new Error('Could not find the trip. Please check the invitation code.')
    }

    closeJoinModal()
    showToast('Welcome aboard! You joined the trip.')
    await renderTripWorkspace(tripId)

  } catch (error) {
    errorBox.textContent = error.message

  } finally {
    if (button.isConnected) {
      button.disabled = false
      button.innerHTML = 'Join trip <span>↗</span>'
    }
  }
}

// --------------------------------------------------

// TRIP WORKSPACE
// --------------------------------------------------

async function renderTripWorkspace(tripId) {
  app.innerHTML = `
    <div class="app-loading">
      <span class="loader"></span>
      <p>Opening your adventure...</p>
    </div>
  `

  const { data: trip, error } = await supabase
    .from('trips')
    .select('*')
    .eq('id', tripId)
    .single()

  if (error) {
    console.error('Could not load trip:', error)
    showToast(error.message)
    await renderDashboard()
    return
  }

  activeTrip = trip
  const tripDuration = Math.max(
  1,
  Math.round(
    (new Date(trip.end_date + 'T00:00:00') -
     new Date(trip.start_date + 'T00:00:00')) / 86400000
  ) + 1
)

// =========================================
// TRIP COUNTDOWN AND PROGRESS
// =========================================

const today = new Date()
today.setHours(0, 0, 0, 0)

const tripStart = new Date(trip.start_date + 'T00:00:00')
const tripEnd = new Date(trip.end_date + 'T00:00:00')

const daysUntilStart = Math.ceil(
  (tripStart - today) / 86400000
)

let tripStatus = 'upcoming'
let tripProgress = 0

if (today > tripEnd) {
  tripStatus = 'completed'
  tripProgress = 100
} else if (today >= tripStart) {
  tripStatus = 'ongoing'

  const elapsedDays = Math.floor(
    (today - tripStart) / 86400000
  ) + 1

  tripProgress = Math.min(
    100,
    Math.round((elapsedDays / tripDuration) * 100)
  )
}

  const destinationPhotoUrl = await getDestinationImage(trip.destination)

  const { count, error: memberCountError } = await supabase
    .from('trip_members')
    .select('*', { count: 'exact', head: true })
    .eq('trip_id', tripId)
    .is('left_at', null)

  if (memberCountError) {
    console.error('Could not load member count:', memberCountError)
  }

  app.innerHTML = `
    <div class="trip-hub">

      <header class="trip-hub-nav">
        ${brand()}

        <button class="trip-hub-back" id="back-dashboard">
          ← Back to my trips
        </button>
      </header>

      <section
        class="trip-hub-hero"
        style="--trip-image: url('${destinationPhotoUrl || photos[0]}')"
      >
        <div class="trip-hub-hero-overlay"></div>

        <div class="trip-hub-hero-content">
          <span class="trip-hub-caption">
            YOUR NEXT ADVENTURE
          </span>

          <h1>${escapeHTML(trip.name)}</h1>

          <div class="trip-hub-meta">
            <span>${escapeHTML(trip.origin)}</span>
            <span class="trip-hub-arrow">→</span>
            <span>${escapeHTML(trip.destination)}</span>
          </div>
        </div>
      </section>

      <main class="trip-hub-content">

        <section class="trip-hub-intro">
          <div>
            <span class="trip-hub-eyebrow">THE PLAN SO FAR</span>
            <h2>Make memories. Not spreadsheets.</h2>
            <p>
              Everything you need to plan, explore and manage
              this adventure with your people.
            </p>
          </div>

          <div class="trip-hub-date-card">
            <span>YOUR TRAVEL DATES</span>
            <strong>
              ${escapeHTML(formatDate(trip.start_date))}
            </strong>
            <small>
              to ${escapeHTML(formatDate(trip.end_date))}
            </small>
          </div>
        </section>

        <section class="trip-hub-stats">

          <div class="trip-hub-stat">
            <span class="trip-hub-stat-icon">♧</span>
            <div>
              <small>TRAVEL BUDDIES</small>
              <strong>${count ?? 1}</strong>
            </div>
          </div>

          <div class="trip-hub-stat">
            <span class="trip-hub-stat-icon">◷</span>
            <div>
              <small>TRIP STATUS</small>
              <strong>Planning</strong>
            </div>
          </div>

          <div class="trip-hub-stat">
            <span class="trip-hub-stat-icon">＄</span>
            <div>
              <small>CURRENCY</small>
              <strong>${escapeHTML(trip.currency || 'INR')}</strong>
            </div>
          </div>

        </section>

<!-- DYNAMIC DESTINATION SHOWCASE -->

<section class="destination-showcase">

  <div class="destination-showcase-image">
    <img
      id="destination-showcase-img"
      src="${destinationPhotoUrl || photos[0]}"
      alt="${escapeHTML(trip.destination)} travel destination"
    >

    <div class="destination-showcase-overlay"></div>

    <div class="destination-showcase-content">
      <span>YOUR DESTINATION</span>
      <h2>${escapeHTML(trip.destination)}</h2>
      <p>
        Your next adventure starts here.
        Discover the places, experiences and memories waiting for you.
      </p>
    </div>
  </div>

  <div class="destination-showcase-bottom">
    <span>✦ MADE FOR YOUR NEXT ADVENTURE</span>
    <span>${escapeHTML(trip.destination.toUpperCase())}</span>
  </div>

</section>

<!-- TRIP COUNTDOWN -->
<section class="trip-countdown">
  <div class="countdown-info">
    <span class="countdown-label">YOUR JOURNEY STATUS</span>

    <h2>
      ${
        tripStatus === 'upcoming'
          ? `${daysUntilStart} days to go!`
          : tripStatus === 'ongoing'
            ? 'Your adventure is underway!'
            : 'Adventure completed!'
      }
    </h2>

    <p>
      ${
        tripStatus === 'upcoming'
          ? 'Get ready. Your next adventure is getting closer.'
          : tripStatus === 'ongoing'
            ? 'Enjoy every moment of your journey.'
            : 'Hope you made unforgettable memories.'
      }
    </p>
  </div>

  <div class="countdown-progress">
    <div class="countdown-progress-top">
      <span>TRIP PROGRESS</span>
      <strong>${tripProgress}%</strong>
    </div>

    <div class="countdown-track">
      <div
        class="countdown-fill"
        style="width: ${tripProgress}%"
      ></div>
    </div>

    <div class="countdown-dates">
      <span>${trip.start_date}</span>
      <span>${trip.end_date}</span>
    </div>
  </div>
</section>


<!-- TRIP DETAILS -->
<section class="trip-details-section">

  <div class="trip-details-heading">
    <div>
      <span>THE ESSENTIALS</span>
      <h2>Trip at a glance.</h2>
      <p>All your important travel details, together in one place.</p>
    </div>
    <div class="trip-details-icon">✦</div>
  </div>

  <div class="trip-details-grid">

    <div class="trip-detail-card">
      <span class="trip-detail-icon">⌖</span>
      <span class="trip-detail-label">STARTING POINT</span>
      <strong>${escapeHTML(trip.start_location || 'Not specified')}</strong>
    </div>

    <div class="trip-detail-card">
      <span class="trip-detail-icon">✈</span>
      <span class="trip-detail-label">DESTINATION</span>
      <strong>${escapeHTML(trip.destination || 'Not specified')}</strong>
    </div>

    <div class="trip-detail-card">
      <span class="trip-detail-icon">↗</span>
      <span class="trip-detail-label">DEPARTURE</span>
      <strong>${trip.start_date}</strong>
    </div>

    <div class="trip-detail-card">
      <span class="trip-detail-icon">↙</span>
      <span class="trip-detail-label">RETURN DATE</span>
      <strong>${trip.end_date}</strong>
    </div>

    <div class="trip-detail-card">
      <span class="trip-detail-icon">◷</span>
      <span class="trip-detail-label">DURATION</span>
      <strong>${tripDuration} days</strong>
    </div>

    <div class="trip-detail-card">
      <span class="trip-detail-icon">♧</span>
      <span class="trip-detail-label">TRAVELLERS</span>
      <strong>${count ?? 0} members</strong>
    </div>

    <div class="trip-detail-card">
      <span class="trip-detail-icon">₹</span>
      <span class="trip-detail-label">CURRENCY</span>
      <strong>${escapeHTML(trip.currency || 'INR')}</strong>
    </div>

  </div>
</section>


        <section class="trip-hub-tool-section">

<section class="journey-preview">

  <div class="journey-preview-heading">
    <div>
      <span class="trip-hub-eyebrow">THE ADVENTURE AWAITS</span>
      <h2>Your journey, at a glance.</h2>
      <p>A little planning. A lot of unforgettable memories.</p>
    </div>

    <span class="journey-duration">${tripDuration} DAYS</span>
  </div>

  <div class="journey-route">

    <div class="journey-point">
      <span class="journey-dot journey-start"></span>
      <div>
        <small>YOUR JOURNEY BEGINS</small>
        <h3>${escapeHTML(trip.origin)}</h3>
        <p>${escapeHTML(formatDate(trip.start_date))}</p>
      </div>
    </div>

    <div class="journey-connector">
      <span>✦</span>
      <div></div>
      <span>✦</span>
    </div>

    <div class="journey-point">
      <span class="journey-dot journey-end"></span>
      <div>
        <small>YOUR DESTINATION</small>
        <h3>${escapeHTML(trip.destination)}</h3>
        <p>${escapeHTML(formatDate(trip.end_date))}</p>
      </div>
    </div>

  </div>

  <div class="journey-preview-footer">
    <span>✦</span>
    <p>Every great journey starts somewhere.</p>
    <span>✦</span>
  </div>

</section>


          <div class="trip-hub-section-heading">
            <div>
              <span class="trip-hub-eyebrow">YOUR TRIP WORKSPACE</span>
              <h2>Everything in one place.</h2>
            </div>

            <span class="trip-hub-tool-count">04 TOOLS</span>
          </div>

          <div class="trip-hub-tools">

            <button class="trip-hub-tool trip-hub-featured"
              id="open-route-planner">

              <span class="trip-hub-tool-icon">⌖</span>

              <span class="trip-hub-tool-label">01 / EXPLORE</span>

              <strong>Route planner</strong>

              <small>
                Design your journey, add destinations
                and map every stop along the way.
              </small>

              <span class="trip-hub-tool-action">
                Plan your route ↗
              </span>
            </button>

            <button class="trip-hub-tool" id="open-members">

              <span class="trip-hub-tool-icon">♧</span>

              <span class="trip-hub-tool-label">02 / PEOPLE</span>

              <strong>Your people</strong>

              <small>
                Bring your friends together and
                manage everyone in your travel crew.
              </small>

              <span class="trip-hub-tool-action">
                Manage members ↗
              </span>
            </button>

            <button class="trip-hub-tool" id="open-expenses">

              <span class="trip-hub-tool-icon">＄</span>

              <span class="trip-hub-tool-label">03 / MONEY</span>

              <strong>Shared expenses</strong>

              <small>
                Record trip spending, split bills
                and keep track of who paid.
              </small>

              <span class="trip-hub-tool-action">
                Track expenses ↗
              </span>
            </button>

            <button class="trip-hub-tool" id="open-settlements">

              <span class="trip-hub-tool-icon">⇄</span>

              <span class="trip-hub-tool-label">04 / BALANCES</span>

              <strong>Settle up</strong>

              <small>
                See everyone's balances and
                find the easiest way to settle debts.
              </small>

              <span class="trip-hub-tool-action">
                View balances ↗
              </span>
            </button>

          </div>
        </section>

        <footer class="trip-hub-footer">
          <span>TRIPSPLIT</span>
          <span>GOOD TRIPS. FAIR SPLITS.</span>
        </footer>

      </main>
    </div>
  `

  document
    .querySelector('#back-dashboard')
    .addEventListener('click', () => {
      renderDashboard()
    })

  document
    .querySelector('#open-members')
    .addEventListener('click', () => {
      renderMembers(trip)
    })

  document
    .querySelector('#open-route-planner')
    .addEventListener('click', () => {
      renderRoutePlanner(trip)
    })

  document
    .querySelector('#open-expenses')
    .addEventListener('click', () => {
      renderExpenses(trip)
    })

  document
    .querySelector('#open-settlements')
    .addEventListener('click', () => {
      renderSettlements(trip)
    })


const destinationImage = document.querySelector(
  '#destination-showcase-img'
)

if (destinationImage) {
  destinationImage.addEventListener('error', () => {
    destinationImage.onerror = null
    destinationImage.src = photos[0]
  })
}
}


// --------------------------------------------------
// MEMBERS
// --------------------------------------------------

async function renderMembers(trip) {
  app.innerHTML = `
    <div class="app-loading">
      <span class="loader"></span>
      <p>Gathering your travel crew…</p>
    </div>
  `

  try {
    const { data: members, error } = await supabase
      .from('trip_members')
      .select('id, user_id, role, joined_at, left_at')
      .eq('trip_id', trip.id)
      .is('left_at', null)
      .order('joined_at', { ascending: true })

    if (error) throw error

    const userIds = [...new Set((members || []).map(member => member.user_id))]
    let profiles = []

    if (userIds.length) {
      const { data, error: profileError } = await supabase
        .from('profiles')
        .select('id, display_name')
        .in('id', userIds)

      if (profileError) throw profileError
      profiles = data || []
    }

    const profileMap = new Map(
      profiles.map(profile => [profile.id, profile.display_name])
    )

    const memberList = (members || []).map(member => {
      const name = profileMap.get(member.user_id) || 'Traveler'
      const isYou = member.user_id === currentUser.id

      return {
        ...member,
        name,
        isYou,
        isAdmin: ['admin', 'owner', 'organizer'].includes(
          String(member.role || '').toLowerCase()
        )
      }
    })

    memberList.sort((a, b) => {
      if (a.isAdmin !== b.isAdmin) return a.isAdmin ? -1 : 1
      return a.name.localeCompare(b.name)
    })

    const currentMember = memberList.find(member => member.isYou)
    const isAdmin = currentMember?.isAdmin || false
    const inviteCode = trip.invite_code || ''

    const memberCards = memberList.map(member => `
      <article class="member-card">
        <div class="profile-avatar">
          ${escapeHTML(initials(member.name))}
        </div>

        <div class="member-info">
          <strong>
            ${escapeHTML(member.name)}
            ${member.isYou ? '<span>(You)</span>' : ''}
          </strong>
          <small>
            Joined ${escapeHTML(formatDate(member.joined_at?.slice(0, 10)))}
          </small>
        </div>

        <span class="member-role ${member.isAdmin ? 'admin-role' : 'normal-role'}">
          ${member.isAdmin ? 'ADMIN' : 'MEMBER'}
        </span>
      </article>
    `).join('')

    const canLeave = memberList.length > 1 && !isAdmin

    app.innerHTML = `
      <div class="workspace-page">
        <header class="workspace-top">
          ${brand()}
          <button class="button button-ghost" id="members-back">
            ← Back to trip
          </button>
        </header>

        <section class="workspace-content">
          <div class="workspace-heading">
            <div>
              <span class="eyebrow">THE PEOPLE BEHIND THE JOURNEY</span>
              <h2>Your travel crew<span>.</span></h2>
              <p class="muted">
                Everyone joining this adventure, all in one place.
              </p>
            </div>

            <span class="workspace-status">
              ● ${memberList.length} ACTIVE
            </span>
          </div>

          <section class="members-invite-panel">
            <div>
              <span class="eyebrow">INVITE YOUR PEOPLE</span>
              <h2>Good trips are better together.</h2>
              <p>Share this code with friends so they can join your trip.</p>
            </div>

            <div class="invite-code-row">
              <strong id="invite-code">
                ${escapeHTML(inviteCode || 'No code available')}
              </strong>

              <button class="button button-primary" id="copy-invite"
                ${inviteCode ? '' : 'disabled'}>
                Copy code ↗
              </button>
            </div>
          </section>

          <section class="members-list-section">
            <div class="section-topline">
              <div>
                <span class="eyebrow">YOUR GROUP</span>
                <h2>Trip members<span>.</span></h2>
              </div>
              <span>${memberList.length} people</span>
            </div>

            <div class="members-list">
              ${memberCards || '<p class="muted">No active members found.</p>'}
            </div>
          </section>

          <section class="leave-trip-panel">
            <div>
              <strong>Leave this trip</strong>
              <p>
                ${
                  isAdmin && memberList.length > 1
                    ? 'As the admin, transfer ownership before leaving.'
                    : memberList.length === 1
                      ? 'You are the only member. You cannot leave this trip yet.'
                      : 'You will no longer appear as an active member.'
                }
              </p>
            </div>

            <button class="button button-ghost" id="leave-trip"
              ${canLeave ? '' : 'disabled'}>
              Leave trip
            </button>
          </section>
        </section>
      </div>
    `

    document.querySelector('#members-back').addEventListener('click', () => {
      renderTripWorkspace(trip.id)
    })

    document.querySelector('#copy-invite')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(inviteCode)
        showToast('Invitation code copied!')
      } catch {
        showToast('Could not copy automatically. Please copy the code manually.')
      }
    })

    document.querySelector('#leave-trip').addEventListener('click', async () => {
      if (!canLeave) return

      const confirmed = confirm(
        `Are you sure you want to leave "${trip.name}"?`
      )

      if (!confirmed) return

      const button = document.querySelector('#leave-trip')
      button.disabled = true
      button.textContent = 'Leaving…'

      try {
        const { data, error } = await supabase
          .from('trip_members')
          .update({ left_at: new Date().toISOString() })
          .eq('trip_id', trip.id)
          .eq('user_id', currentUser.id)
          .is('left_at', null)
          .select('id')
          .maybeSingle()

        if (error) throw error

        if (!data) {
          throw new Error('Membership was not updated. Check your permissions.')
        }

        showToast('You have left the trip.')
        await renderDashboard()

      } catch (error) {
        showToast(error.message)
        button.disabled = false
        button.textContent = 'Leave trip'
      }
    })

  } catch (error) {
    app.innerHTML = `
      <div class="workspace-page">
        <section class="workspace-content">
          <h2>Could not load members.</h2>
          <p class="form-error">${escapeHTML(error.message)}</p>
          <button class="button button-primary" id="members-error-back">
            Back to trip
          </button>
        </section>
      </div>
    `

    document.querySelector('#members-error-back').addEventListener('click', () => {
      renderTripWorkspace(trip.id)
    })
  }
}

// --------------------------------------------------
// ROUTE PLANNER
// --------------------------------------------------

async function renderRoutePlanner(trip) {
  activeTrip = trip
  routeMap = null
  routeLayers = []

  app.innerHTML = `
    <div class="app-loading">
      <span class="loader"></span>
      <p>Loading your route…</p>
    </div>
  `

  const { data, error } = await supabase
    .from('trip_stops')
    .select('*')
    .eq('trip_id', trip.id)
    .order('position', { ascending: true })

  if (error) {
    app.innerHTML = `
      <main class="route-error">
        <h2>One quick setup step remains</h2>
        <p>${escapeHTML(error.message)}</p>
        <p>Check your trip_stops table configuration in Supabase.</p>
        <button class="button button-primary" id="route-back">
          Back to trip
        </button>
      </main>
    `

    document.querySelector('#route-back').addEventListener('click', () => {
      renderTripWorkspace(trip.id)
    })

    return
  }

  routeStops = data || []

  app.innerHTML = `
    <main class="route-page">
      <header class="route-top">
        <button class="route-back" id="route-back">← Trip overview</button>
        <div>${brand()}</div>
        <span class="route-trip-label">${escapeHTML(trip.name)}</span>
      </header>

      <section class="route-heading">
        <div>
          <span class="eyebrow">DESIGN YOUR JOURNEY</span>
          <h1>Take the <em>long way.</em></h1>
          <p>
            Build a multi-stop route, choose how you'll travel
            and keep every detour in the plan.
          </p>
        </div>

        <div class="route-counter">
          <strong id="stop-count">${routeStops.length + 2}</strong>
          <span>STOPS ON YOUR ROUTE</span>
        </div>
      </section>

      <section class="route-layout">
        <div class="route-itinerary-panel">
          <div class="route-panel-head">
            <div>
              <span class="eyebrow">YOUR ITINERARY</span>
              <h2>
                ${escapeHTML(trip.origin)}
                <span>→</span>
                ${escapeHTML(trip.destination)}
              </h2>
            </div>
            <span class="live-pill">● SAVED TO TRIP</span>
          </div>

          <div id="route-stop-list" class="route-stop-list"></div>

          <form id="add-stop-form" class="add-stop-form">
            <label for="new-stop-name">Add a stop along the way</label>

            <div class="add-stop-row">
              <input id="new-stop-name" name="name"
                placeholder="e.g. Ajmer, Rajasthan" required maxlength="100">

              <button class="button button-primary" type="submit">
                ＋ Add stop
              </button>
            </div>

            <small>We'll find it on the map automatically.</small>
          </form>

          <p class="route-feedback" id="route-feedback" aria-live="polite"></p>
        </div>

        <div class="route-map-panel">
          <div class="map-heading">
            <div>
              <span class="eyebrow">THE BIG PICTURE</span>
              <h2>Your route map</h2>
            </div>
            <span>OPENSTREETMAP</span>
          </div>

          <div id="trip-route-map" class="trip-route-map"></div>

          <div class="map-legend">
            <span><i class="legend-origin"></i> Start</span>
            <span><i class="legend-stop"></i> Added stop</span>
            <span><i class="legend-end"></i> Destination</span>
          </div>
        </div>
      </section>

      <footer class="route-footer">
        <span>✳ Every great trip has a few detours.</span>
        <button class="button button-ghost" id="route-done">
          Done planning →
        </button>
      </footer>
    </main>
  `

  document.querySelector('#route-back').addEventListener('click', () => {
    renderTripWorkspace(trip.id)
  })

  document.querySelector('#route-done').addEventListener('click', () => {
    renderTripWorkspace(trip.id)
  })

  document.querySelector('#add-stop-form').addEventListener('submit', addRouteStop)

  renderRouteStops()
  await initialiseRouteMap()
}

function allRoutePoints() {
  return [
    {
      id: 'origin',
      name: activeTrip.origin,
      fixed: true,
      kind: 'START'
    },
    ...routeStops.map((stop, index) => ({
      ...stop,
      kind: 'STOP',
      index
    })),
    {
      id: 'destination',
      name: activeTrip.destination,
      fixed: true,
      kind: 'FINISH'
    }
  ]
}

function toDateTimeLocal(value) {
  if (!value) return ''

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return ''

  const localDate = new Date(
    date.getTime() - date.getTimezoneOffset() * 60000
  )

  return localDate.toISOString().slice(0, 16)
}
function renderRouteStops() {
  const list = document.querySelector('#route-stop-list')
  if (!list) return

  const points = allRoutePoints()
  document.querySelector('#stop-count').textContent = points.length

  list.innerHTML = points.map((point, index) => {
    const fixed = point.fixed

    const transport = index > 0
      ? `
        <div class="leg-editor">
          <span>↓ NEXT LEG</span>
          <select data-leg="${escapeHTML(point.id)}"
            aria-label="Transport to ${escapeHTML(point.name)}">
            <option value="car" ${point.transport_mode === 'car' ? 'selected' : ''}>🚗 Car / Cab</option>
            <option value="bus" ${point.transport_mode === 'bus' ? 'selected' : ''}>🚌 Bus</option>
            <option value="train" ${point.transport_mode === 'train' ? 'selected' : ''}>🚆 Train</option>
            <option value="flight" ${point.transport_mode === 'flight' ? 'selected' : ''}>✈️ Flight</option>
            <option value="bike" ${point.transport_mode === 'bike' ? 'selected' : ''}>🏍️ Bike</option>
            <option value="walking" ${point.transport_mode === 'walking' ? 'selected' : ''}>🚶 Walking</option>
          </select>
        </div>
      `
      : ''

    return `
      <article class="route-stop ${fixed ? 'fixed-stop' : 'editable-stop'}">
                <img
          data-stop-photo="${escapeHTML(point.name)}"
          alt="${escapeHTML(point.name)}"
          hidden
          style="
            width: 100%;
            height: 150px;
            object-fit: cover;
            border-radius: 12px;
            margin-bottom: 14px;
          "
        >
      <div class="stop-marker ${
          index === 0 ? 'marker-start' :
          index === points.length - 1 ? 'marker-end' : ''
        }">
          ${index + 1}
        </div>

        <div class="stop-main">
          <div class="stop-title-row">
            <div>
              <span class="stop-kind">${point.kind}</span>
              <h3>${escapeHTML(point.name)}</h3>
            </div>

            ${
              fixed
                ? '<span class="fixed-tag">FIXED</span>'
                : `
                  <div class="stop-actions">
                    <button type="button" data-move="up"
                      data-id="${escapeHTML(point.id)}"
                      ${point.index === 0 ? 'disabled' : ''}
                      title="Move up">↑</button>

                    <button type="button" data-move="down"
                      data-id="${escapeHTML(point.id)}"
                      ${point.index === routeStops.length - 1 ? 'disabled' : ''}
                      title="Move down">↓</button>

                    <button type="button"
                      data-delete-stop="${escapeHTML(point.id)}"
                      title="Remove stop">×</button>
                  </div>
                `
            }
          </div>

          ${
            !fixed
              ? `
                <div class="stop-details">
                  <label>Arrival
                    <input type="datetime-local"
                      data-stop-field="arrival_at"
                      data-id="${escapeHTML(point.id)}"
                      value="${escapeHTML(toDateTimeLocal(point.arrival_at))}">
                  </label>

                  <label>Departure
                    <input type="datetime-local"
                      data-stop-field="departure_at"
                      data-id="${escapeHTML(point.id)}"
                      value="${escapeHTML(toDateTimeLocal(point.departure_at))}">
                  </label>

                  <label class="stay-field">Stay (hours)
                    <input type="number" min="0" max="720" step="0.5"
                      data-stop-field="stay_hours"
                      data-id="${escapeHTML(point.id)}"
                      value="${point.stay_minutes == null ? '' : Number(point.stay_minutes) / 60}"
                      placeholder="e.g. 3">
                  </label>
                </div>

                <label class="stop-notes">Notes
                  <input data-stop-field="notes"
                    data-id="${escapeHTML(point.id)}"
                    value="${escapeHTML(point.notes || '')}"
                    placeholder="Anything the group should know?">
                </label>
              `
              : ''
          }

          ${transport}
        </div>
      </article>
    `
  }).join('')


  // Load a relevant Wikipedia photo for each route location
  const stopPhotos = list.querySelectorAll('[data-stop-photo]')

  stopPhotos.forEach(async img => {
    const place = img.dataset.stopPhoto

    try {
      const search = encodeURIComponent(place)

      const response = await fetch(
        `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${search}&gsrnamespace=0&gsrlimit=5&prop=pageimages&piprop=thumbnail&pithumbsize=800&format=json&origin=*`
      )

      if (!response.ok) return

      const data = await response.json()
      const pages = Object.values(data.query?.pages || {})
      const matchedPage = pages.find(page => page.thumbnail?.source)

      if (matchedPage) {
        img.src = matchedPage.thumbnail.source
        img.hidden = false
      }
    } catch (error) {
      console.error(`Could not load photo for ${place}:`, error)
    }
  })


  list.querySelectorAll('[data-move]').forEach(button => {
    button.addEventListener('click', () => {
      moveRouteStop(button.dataset.id, button.dataset.move)
    })
  })

  list.querySelectorAll('[data-delete-stop]').forEach(button => {
    button.addEventListener('click', () => {
      deleteRouteStop(button.dataset.deleteStop)
    })
  })

  list.querySelectorAll('[data-leg]').forEach(select => {
    select.addEventListener('change', () => {
      updateRouteField(select.dataset.leg, 'transport_mode', select.value)
    })
  })

  list.querySelectorAll('[data-stop-field]').forEach(input => {
    input.addEventListener('change', () => {
      const value = input.dataset.stopField === 'stay_hours'
        ? Math.round(Number(input.value || 0) * 60)
        : input.value

      updateRouteField(input.dataset.id, input.dataset.stopField, value)
    })
  })
}

// --------------------------------------------------
// GEOCODING
// --------------------------------------------------

async function geocodePlace(name) {
  const response = await fetch(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(name)}`,
    {
      headers: { 'Accept-Language': 'en' }
    }
  )

  if (!response.ok) {
    throw new Error('Map search is temporarily unavailable. Please try again.')
  }

  const results = await response.json()

  if (!results.length) {
    throw new Error(`Couldn't find "${name}". Try adding a city or state.`)
  }

  return {
    lat: Number(results[0].lat),
    lng: Number(results[0].lon),
    display: results[0].display_name
  }
}

// --------------------------------------------------
// ADD ROUTE STOP
// --------------------------------------------------

async function addRouteStop(event) {
  event.preventDefault()

  const form = event.currentTarget
  const input = form.elements.name
  const name = input.value.trim()
  const button = form.querySelector('button')
  const feedback = document.querySelector('#route-feedback')

  button.disabled = true
  button.textContent = 'Finding place…'
  feedback.textContent = ''

  try {
    const place = await geocodePlace(name)

    const { data, error } = await supabase
      .from('trip_stops')
      .insert({
        trip_id: activeTrip.id,
        name,
        latitude: place.lat,
        longitude: place.lng,
        position: routeStops.length + 1,
        transport_mode: 'car',
        created_by: currentUser.id
      })
      .select()
      .single()

    if (error) throw error

    routeStops.push(data)
    input.value = ''

    renderRouteStops()
    await drawRouteMap()

    feedback.textContent = `${name} added to your journey.`

  } catch (error) {
    feedback.textContent = error.message

  } finally {
    button.disabled = false
    button.textContent = '＋ Add stop'
  }
}

// --------------------------------------------------
// UPDATE ROUTE STOP
// --------------------------------------------------


async function updateRouteField(id, field, value) {
  const stop = routeStops.find(item => item.id === id)
  if (!stop) {
    showToast('Route stop not found.')
    return
  }

 let savedValue = value

if (
  (field === 'arrival_at' || field === 'departure_at') &&
  value
) {
  savedValue = new Date(value).toISOString()
}

const update = { [field]: savedValue }

  try {
    const { data, error } = await supabase
      .from('trip_stops')
      .update(update)
      .eq('id', id)
      .select()

    if (error) {
      console.error('Route stop update failed:', error)
      showToast(`Could not save: ${error.message}`)
      return
    }

    if (!data || data.length === 0) {
      console.error('No trip_stops row was updated for ID:', id)
      showToast('No matching stop was updated. Check database permissions.')
      return
    }

    Object.assign(stop, update)

    if (field === 'transport_mode') {
      showToast('Travel mode updated.')
    } else if (field === 'arrival_at' || field === 'departure_at') {
      showToast('Date and time saved.')
    } else if (field === 'stay_hours') {
      showToast('Stay duration saved.')
    } else if (field === 'notes') {
      showToast('Notes saved.')
    }

  } catch (error) {
    console.error('Unexpected route update error:', error)
    showToast('Something went wrong while saving.')
  }
}


// --------------------------------------------------
// REORDER ROUTE STOPS
// --------------------------------------------------

async function moveRouteStop(id, direction) {
  const index = routeStops.findIndex(stop => stop.id === id)

  const target = direction === 'up' ? index - 1 : index + 1

  if (index < 0 || target < 0 || target >= routeStops.length) return

  ;[routeStops[index], routeStops[target]] =
    [routeStops[target], routeStops[index]]

  const updates = routeStops.map((stop, position) => ({
    id: stop.id,
    position: position + 1
  }))

  for (const item of updates) {
    const { error } = await supabase
      .from('trip_stops')
      .update({ position: item.position })
      .eq('id', item.id)

    if (error) {
      showToast(`Couldn't reorder stops: ${error.message}`)
      return
    }
  }

  renderRouteStops()
  await drawRouteMap()
}

// --------------------------------------------------
// DELETE ROUTE STOP
// --------------------------------------------------

async function deleteRouteStop(id) {
  const stop = routeStops.find(item => item.id === id)

  if (!stop || !confirm(`Remove ${stop.name} from this route?`)) return

  const { error } = await supabase
    .from('trip_stops')
    .delete()
    .eq('id', id)

  if (error) {
    showToast(error.message)
    return
  }

  routeStops = routeStops.filter(item => item.id !== id)

  routeStops.forEach((item, index) => {
    item.position = index + 1
  })

  for (const item of routeStops) {
    const { error: updateError } = await supabase
      .from('trip_stops')
      .update({ position: item.position })
      .eq('id', item.id)

    if (updateError) {
      showToast(`Stop deleted, but reordering failed: ${updateError.message}`)
      break
    }
  }

  renderRouteStops()
  await drawRouteMap()

  showToast('Stop removed from your route.')
}

// --------------------------------------------------
// LEAFLET MAP
// --------------------------------------------------

async function initialiseRouteMap() {
  const mapElement = document.querySelector('#trip-route-map')
  if (!mapElement) return

  routeMap = L.map(mapElement, {
    scrollWheelZoom: false
  }).setView([26.5, 74.5], 6)

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19
  }).addTo(routeMap)

  await drawRouteMap()

  setTimeout(() => {
    routeMap?.invalidateSize()
  }, 100)
}

async function drawRouteMap() {
  if (!routeMap) return

  routeLayers.forEach(layer => routeMap.removeLayer(layer))
  routeLayers = []

  const points = allRoutePoints()
  const coordinates = []

  for (const point of points) {
    try {
      let location

      if (
        point.latitude != null &&
        point.longitude != null
      ) {
        location = {
          lat: Number(point.latitude),
          lng: Number(point.longitude)
        }
      } else {
        location = await geocodePlace(`${point.name}, India`)
      }

      coordinates.push([location.lat, location.lng])

      const color =
        point.id === 'origin'
          ? '#b7f477'
          : point.id === 'destination'
            ? '#f3a66d'
            : '#e8f0e8'

      const marker = L.circleMarker(
        [location.lat, location.lng],
        {
          radius: point.fixed ? 9 : 7,
          color: '#132019',
          weight: 3,
          fillColor: color,
          fillOpacity: 1
        }
      ).bindPopup(
        `<strong>${escapeHTML(point.name)}</strong><br>${point.kind}`
      )

      marker.addTo(routeMap)
      routeLayers.push(marker)

    } catch (error) {
      console.warn(`Could not map ${point.name}:`, error.message)
    }
  }


if (coordinates.length > 1) {
  try {
    const routeCoordinates = coordinates
      .map(([lat, lng]) => `${lng},${lat}`)
      .join(';')

    const response = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${routeCoordinates}?overview=full&geometries=geojson`
    )

    if (!response.ok) {
      throw new Error('Routing service unavailable')
    }

    const data = await response.json()

    if (!data.routes || !data.routes.length) {
      throw new Error('No road route found')
    }

    const roadRoute = data.routes[0]

    routeDistanceKm = roadRoute.distance / 1000
    routeDurationMinutes = roadRoute.duration / 60

    const roadCoordinates =
      roadRoute.geometry.coordinates.map(([lng, lat]) => [lat, lng])

    const roadLine = L.polyline(roadCoordinates, {
      color: '#b7f477',
      weight: 5,
      opacity: 0.9
    }).addTo(routeMap)

    routeLayers.push(roadLine)

    routeMap.fitBounds(roadLine.getBounds(), {
      padding: [35, 35]
    })

    console.log('Route distance:', routeDistanceKm.toFixed(1), 'km')
    console.log(
      'Estimated driving time:',
      Math.round(routeDurationMinutes),
      'minutes'
    )

  } catch (error) {
    console.error('Road routing failed:', error)

    // Keep the existing straight-line route as fallback
    const line = L.polyline(coordinates, {
      color: '#b7f477',
      weight: 4,
      opacity: 0.85,
      dashArray: '8 9'
    }).addTo(routeMap)

    routeLayers.push(line)

    routeMap.fitBounds(line.getBounds(), {
      padding: [35, 35]
    })
  }

} else if (coordinates.length === 1) {
  routeMap.setView(coordinates[0], 8)
}

}

// --------------------------------------------------
// SHARED EXPENSES
// --------------------------------------------------

let expenseMembers = []
let expenseCurrency = 'INR'

// Format money using integer paise
function formatMoney(paise, currency = expenseCurrency) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2
  }).format(Number(paise || 0) / 100)
}

// Load active trip members
async function loadExpenseMembers(trip) {
  const { data: members, error } = await supabase
    .from('trip_members')
    .select('user_id, role, joined_at')
    .eq('trip_id', trip.id)
    .is('left_at', null)
    .order('joined_at', { ascending: true })

  if (error) throw error

  const ids = [...new Set((members || []).map(m => m.user_id))]

  let profiles = []

  if (ids.length) {
    const { data, error: profileError } = await supabase
      .from('profiles')
      .select('id, display_name')
      .in('id', ids)

    if (profileError) throw profileError

    profiles = data || []
  }

  const names = new Map(
    profiles.map(profile => [profile.id, profile.display_name])
  )

  expenseMembers = (members || []).map(member => ({
    ...member,
    name: names.get(member.user_id) || 'Traveler'
  }))

  return expenseMembers
}

// Display expenses page
async function renderExpenses(trip) {
  activeTrip = trip
  expenseCurrency = trip.currency || 'INR'

  app.innerHTML = `
    <div class="app-loading">
      <span class="loader"></span>
      <p>Loading shared expenses...</p>
    </div>
  `

  try {
    await loadExpenseMembers(trip)

    const { data: expenses, error } = await supabase
      .from('expenses')
      .select('*')
      .eq('trip_id', trip.id)
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false })

    if (error) throw error

    const expenseIds = (expenses || []).map(e => e.id)

    let shares = []

    if (expenseIds.length) {
      const { data, error: shareError } = await supabase
        .from('expense_shares')
        .select('*')
        .in('expense_id', expenseIds)

      if (shareError) throw shareError

      shares = data || []
    }

    const memberNames = new Map(
      expenseMembers.map(member => [member.user_id, member.name])
    )

    const shareMap = new Map()

    shares.forEach(share => {
      if (!shareMap.has(share.expense_id)) {
        shareMap.set(share.expense_id, [])
      }

      shareMap.get(share.expense_id).push(share)
    })

    const totalPaise = (expenses || []).reduce(
      (sum, expense) => sum + Number(expense.amount_paise),
      0
    )

    const expenseCards = (expenses || []).map(expense => {
  const expenseShares = shareMap.get(expense.id) || []
  const payer = memberNames.get(expense.paid_by) || 'Trip member'

  const participants = expenseShares.map(share => `
    <span class="expense-participant">
      ${escapeHTML(memberNames.get(share.user_id) || 'Traveler')}
      · ${escapeHTML(formatMoney(share.share_paise))}
    </span>
  `).join('')

  return `
    <article class="expense-card">
      <div class="expense-card-main">
        <div class="expense-icon">₹</div>

        <div class="expense-info">
          <strong>${escapeHTML(expense.title)}</strong>
          <small>
            ${escapeHTML(expense.category)}
            · ${escapeHTML(formatDate(expense.expense_date))}
          </small>
          <small>Paid by ${escapeHTML(payer)}</small>
        </div>
      </div>

      <div class="expense-amount">
        <strong>${escapeHTML(formatMoney(expense.amount_paise))}</strong>
        <small>${expenseShares.length} participants</small>
      </div>

      <div class="expense-participants">
        ${participants}
      </div>

      <div class="expense-actions">
        <button
          type="button"
          class="button button-ghost"
          data-edit-expense="${escapeHTML(expense.id)}"
        >
          ✏️ Edit
        </button>

        <button
          type="button"
          class="button button-ghost"
          data-delete-expense="${escapeHTML(expense.id)}"
        >
          🗑️ Delete
        </button>
      </div>
    </article>
  `
}).join('')

    const memberOptions = expenseMembers.map(member => `
      <option value="${escapeHTML(member.user_id)}">
        ${escapeHTML(member.name)}
      </option>
    `).join('')

    const participantOptions = expenseMembers.map(member => `
      <label class="expense-member-option">
        <input
          type="checkbox"
          name="participants"
          value="${escapeHTML(member.user_id)}"
          checked
        >
        <span>${escapeHTML(member.name)}</span>
      </label>
    `).join('')

    app.innerHTML = `
      <div class="workspace-page">
        <header class="workspace-top">
          ${brand()}

          <button class="button button-ghost" id="expenses-back">
            ← Back to trip
          </button>
        </header>

        <section class="workspace-content">
          <div class="workspace-heading">
            <div>
              <span class="eyebrow">MONEY WITHOUT THE MESS</span>
              <h2>Shared expenses<span>.</span></h2>
              <p class="muted">
                Keep track of every payment your group makes.
              </p>
            </div>

            <span class="workspace-status">
              ● ${expenseMembers.length} ACTIVE MEMBERS
            </span>
          </div>

          <section class="expense-summary">
            <div>
              <small>TOTAL TRIP EXPENSES</small>
              <strong>${escapeHTML(formatMoney(totalPaise))}</strong>
            </div>

            <div>
              <small>RECORDED EXPENSES</small>
              <strong>${(expenses || []).length}</strong>
            </div>
          </section>

          <section class="expense-form-panel">
            <span class="eyebrow">ADD A NEW EXPENSE</span>
            <h2>Who spent what?</h2>

            <form id="expense-form" class="form-stack">
              <label>Expense title
                <input
                  name="title"
                  placeholder="e.g. Dinner at Jaipur"
                  maxlength="100"
                  required
                >
              </label>

              <div class="form-two">
                <label>Amount (${escapeHTML(expenseCurrency)})
                  <input
                    name="amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="1200"
                    required
                  >
                </label>

                <label>Category
                  <select name="category" required>
                    <option value="Food">🍜 Food</option>
                    <option value="Transport">🚕 Transport</option>
                    <option value="Stay">🏨 Stay</option>
                    <option value="Activities">🎟️ Activities</option>
                    <option value="Shopping">🛍️ Shopping</option>
                    <option value="Other">Other</option>
                  </select>
                </label>
              </div>

              <div class="form-two">
                <label>Expense date
                  <input
                    name="expense_date"
                    type="date"
                    value="${new Date().toISOString().slice(0, 10)}"
                    min="${escapeHTML(trip.start_date || '')}"
                    max="${escapeHTML(trip.end_date || '')}"
                    required
                  >
                </label>

                <label>Paid by
                  <select name="paid_by" required>
                    ${memberOptions}
                  </select>
                </label>
              </div>

              <label>Split method
                <select name="split_type" id="expense-split-type">
                  <option value="equal">Split equally</option>
                  <option value="exact">Enter exact amounts</option>
                </select>
              </label>

              <div class="expense-participant-panel">
                <strong>Who participated?</strong>
                <p class="muted">
                  Only selected members will share this expense.
                </p>

                <div class="expense-member-list">
                  ${participantOptions}
                </div>
              </div>

              <div id="exact-share-fields" hidden></div>

              <p id="expense-error" class="form-error"
                aria-live="polite"></p>

              <button class="button button-primary button-wide" type="submit">
                Save expense ↗
              </button>
            </form>
          </section>

          <section class="expense-history-section">
            <div class="section-topline">
              <div>
                <span class="eyebrow">THE MONEY TRAIL</span>
                <h2>Expense history<span>.</span></h2>
              </div>
            </div>

            <div class="expense-list">
              ${expenseCards || `
                <div class="empty-state">
                  <div class="empty-icon">₹</div>
                  <h3>No expenses yet.</h3>
                  <p>Add your first expense above.</p>
                </div>
              `}
            </div>
          </section>
        </section>
      </div>
    `

    document.querySelector('#expenses-back')
      .addEventListener('click', () => renderTripWorkspace(trip.id))

    const form = document.querySelector('#expense-form')
    const splitSelect = document.querySelector('#expense-split-type')
    const exactFields = document.querySelector('#exact-share-fields')

    function updateExactFields() {
      const exactMode = splitSelect.value === 'exact'
      exactFields.hidden = !exactMode

      if (!exactMode) {
        exactFields.innerHTML = ''
        return
      }

      const selected = [...form.querySelectorAll(
        'input[name="participants"]:checked'
      )]

      exactFields.innerHTML = `
        <div class="expense-exact-list">
          <strong>Enter each person's share in ${escapeHTML(expenseCurrency)}</strong>

          ${selected.map(input => {
            const member = expenseMembers.find(
              m => m.user_id === input.value
            )

            return `
              <label>
                ${escapeHTML(member?.name || 'Traveler')}
                <input
                  type="number"
                  name="exact_${escapeHTML(input.value)}"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  required
                >
              </label>
            `
          }).join('')}
        </div>
      `
    }

    splitSelect.addEventListener('change', updateExactFields)

    form.querySelectorAll('input[name="participants"]').forEach(input => {
      input.addEventListener('change', updateExactFields)
    })

    form.addEventListener('submit', saveExpense)
document.querySelectorAll('[data-delete-expense]').forEach(button => {
  button.addEventListener('click', () => {
    deleteExpense(button.dataset.deleteExpense, trip)
  })
})

document.querySelectorAll('[data-edit-expense]').forEach(button => {
  button.addEventListener('click', () => {
    editExpense(button.dataset.editExpense, trip)
  })
})
  } catch (error) {
    app.innerHTML = `
      <div class="workspace-page">
        <section class="workspace-content">
          <h2>Could not load expenses.</h2>
          <p class="form-error">${escapeHTML(error.message)}</p>

          <button class="button button-primary" id="expense-error-back">
            Back to trip
          </button>
        </section>
      </div>
    `

    document.querySelector('#expense-error-back')
      .addEventListener('click', () => renderTripWorkspace(trip.id))
  }
}


async function deleteExpense(expenseId, trip) {
  const confirmed = confirm(
    'Are you sure you want to delete this expense? This action cannot be undone.'
  )

  if (!confirmed) return

  try {
    // Delete the expense. Its shares are automatically deleted
    // because expense_shares has ON DELETE CASCADE.
    const { error } = await supabase
      .from('expenses')
      .delete()
      .eq('id', expenseId)
      .eq('trip_id', trip.id)

    if (error) throw error

    showToast('Expense deleted successfully.')

    // Reload expenses and their updated totals.
    await renderExpenses(trip)

  } catch (error) {
    console.error('Delete expense error:', error)
    showToast(error.message || 'Could not delete expense.')
  }
}


async function editExpense(expenseId, trip) {
  try {
    const { data: expense, error } = await supabase
      .from('expenses')
      .select('*')
      .eq('id', expenseId)
      .eq('trip_id', trip.id)
      .single()

    if (error) throw error

    const { data: shares, error: shareError } = await supabase
      .from('expense_shares')
      .select('*')
      .eq('expense_id', expenseId)

    if (shareError) throw shareError

    const shareMap = new Map(
      (shares || []).map(share => [
        share.user_id,
        Number(share.share_paise)
      ])
    )

    const memberOptions = expenseMembers.map(member => `
      <option
        value="${escapeHTML(member.user_id)}"
        ${member.user_id === expense.paid_by ? 'selected' : ''}
      >
        ${escapeHTML(member.name)}
      </option>
    `).join('')

    const participantOptions = expenseMembers.map(member => `
      <label class="expense-member-option">
        <input
          type="checkbox"
          name="edit_participants"
          value="${escapeHTML(member.user_id)}"
          ${shareMap.has(member.user_id) ? 'checked' : ''}
        >
        <span>${escapeHTML(member.name)}</span>
      </label>
    `).join('')

    const date = String(expense.expense_date).slice(0, 10)

    const categories = [
      'Food', 'Transport', 'Stay',
      'Activities', 'Shopping', 'Other'
    ]

    const categoryOptions = categories.map(category => `
      <option value="${category}"
        ${expense.category === category ? 'selected' : ''}>
        ${category}
      </option>
    `).join('')

    const amount = (Number(expense.amount_paise) / 100).toFixed(2)

    app.innerHTML = `
      <div class="workspace-page">
        <header class="workspace-top">
          ${brand()}
          <button class="button button-ghost" id="edit-cancel">
            ← Cancel
          </button>
        </header>

        <section class="workspace-content">
          <div class="workspace-heading">
            <div>
              <span class="eyebrow">UPDATE YOUR RECORD</span>
              <h2>Edit expense<span>.</span></h2>
              <p class="muted">Correct the details and participant shares.</p>
            </div>
          </div>

          <section class="expense-form-panel">
            <form id="edit-expense-form" class="form-stack">

              <label>Expense title
                <input name="title" maxlength="100"
                  value="${escapeHTML(expense.title)}" required>
              </label>

              <div class="form-two">
                <label>Amount (${escapeHTML(expenseCurrency)})
                  <input name="amount" type="number"
                    min="0.01" step="0.01"
                    value="${amount}" required>
                </label>

                <label>Category
                  <select name="category" required>
                    ${categoryOptions}
                  </select>
                </label>
              </div>

              <div class="form-two">
                <label>Expense date
                  <input name="expense_date" type="date"
                    value="${date}"
                    min="${escapeHTML(trip.start_date || '')}"
                    max="${escapeHTML(trip.end_date || '')}"
                    required>
                </label>

                <label>Paid by
                  <select name="paid_by" required>
                    ${memberOptions}
                  </select>
                </label>
              </div>

              <label>Split method
                <select name="split_type" id="edit-split-type">
                  <option value="equal"
                    ${expense.split_type === 'equal' ? 'selected' : ''}>
                    Split equally
                  </option>
                  <option value="exact"
                    ${expense.split_type === 'exact' ? 'selected' : ''}>
                    Enter exact amounts
                  </option>
                </select>
              </label>

              <div class="expense-participant-panel">
                <strong>Who participated?</strong>
                <p class="muted">Select everyone sharing this expense.</p>
                <div class="expense-member-list">
                  ${participantOptions}
                </div>
              </div>

              <div id="edit-exact-fields" hidden></div>

              <p id="edit-expense-error" class="form-error"
                aria-live="polite"></p>

              <button class="button button-primary button-wide" type="submit">
                Update expense ↗
              </button>
            </form>
          </section>
        </section>
      </div>
    `

    document.querySelector('#edit-cancel')
      .addEventListener('click', () => renderExpenses(trip))

    const form = document.querySelector('#edit-expense-form')
    const splitSelect = document.querySelector('#edit-split-type')
    const exactFields = document.querySelector('#edit-exact-fields')

    function updateExactFields() {
      const exactMode = splitSelect.value === 'exact'
      exactFields.hidden = !exactMode

      if (!exactMode) {
        exactFields.innerHTML = ''
        return
      }

      const selected = [
        ...form.querySelectorAll('input[name="edit_participants"]:checked')
      ]

      exactFields.innerHTML = `
        <div class="expense-exact-list">
          <strong>Enter each person's share in ${escapeHTML(expenseCurrency)}</strong>

          ${selected.map(input => {
            const member = expenseMembers.find(
              m => m.user_id === input.value
            )

            const previousShare = shareMap.get(input.value)

            const previousAmount = previousShare === undefined
              ? ''
              : (previousShare / 100).toFixed(2)

            return `
              <label>
                ${escapeHTML(member?.name || 'Traveler')}
                <input
                  type="number"
                  name="edit_exact_${escapeHTML(input.value)}"
                  min="0"
                  step="0.01"
                  value="${previousAmount}"
                  placeholder="0.00"
                  required
                >
              </label>
            `
          }).join('')}
        </div>
      `
    }

    splitSelect.addEventListener('change', updateExactFields)

    form.querySelectorAll('input[name="edit_participants"]')
      .forEach(input => {
        input.addEventListener('change', updateExactFields)
      })

    updateExactFields()

    form.addEventListener('submit', async event => {
      event.preventDefault()

      const errorElement = document.querySelector('#edit-expense-error')
      errorElement.textContent = ''

      try {
        const formData = new FormData(form)

        const title = formData.get('title').trim()
        const amountPaise = Math.round(
          Number(formData.get('amount')) * 100
        )

        const selectedIds = [
          ...form.querySelectorAll(
            'input[name="edit_participants"]:checked'
          )
        ].map(input => input.value)

        const paidBy = formData.get('paid_by')
        const splitType = formData.get('split_type')
        const expenseDate = formData.get('expense_date')

        if (!title || !Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
          throw new Error('Enter a valid title and amount.')
        }

        if (!selectedIds.length) {
          throw new Error('Select at least one participant.')
        }

        if (!selectedIds.includes(paidBy)) {
          throw new Error('The payer must also be a participant.')
        }

        if (
          (trip.start_date && expenseDate < trip.start_date) ||
          (trip.end_date && expenseDate > trip.end_date)
        ) {
          throw new Error('Expense date must be within the trip dates.')
        }

        let newShares = []

        if (splitType === 'equal') {
          const baseShare = Math.floor(amountPaise / selectedIds.length)
          const remainder = amountPaise % selectedIds.length

          newShares = selectedIds.map((userId, index) => ({
            expense_id: expenseId,
            user_id: userId,
            share_paise: baseShare + (index < remainder ? 1 : 0)
          }))
        } else {
          newShares = selectedIds.map(userId => {
            const field = form.querySelector(
              `[name="edit_exact_${CSS.escape(userId)}"]`
            )

            if (!field || field.value === '') {
              throw new Error('Enter every participant share.')
            }

            const sharePaise = Math.round(Number(field.value) * 100)

            if (!Number.isSafeInteger(sharePaise) || sharePaise < 0) {
              throw new Error('Enter valid share amounts.')
            }

            return {
              expense_id: expenseId,
              user_id: userId,
              share_paise: sharePaise
            }
          })

          const sharesTotal = newShares.reduce(
            (sum, share) => sum + share.share_paise, 0
          )

          if (sharesTotal !== amountPaise) {
            throw new Error('Participant shares must add up to the expense amount.')
          }
        }

        // Update the expense details first.
        const { error: updateError } = await supabase
          .from('expenses')
          .update({
            title,
            amount_paise: amountPaise,
            category: formData.get('category'),
            paid_by: paidBy,
            split_type: splitType,
            expense_date: expenseDate
          })
          .eq('id', expenseId)
          .eq('trip_id', trip.id)

        if (updateError) throw updateError

        // Replace the old participant shares.
        const { error: deleteError } = await supabase
          .from('expense_shares')
          .delete()
          .eq('expense_id', expenseId)

        if (deleteError) throw deleteError

        const { error: insertError } = await supabase
          .from('expense_shares')
          .insert(newShares)

        if (insertError) throw insertError

        showToast('Expense updated successfully!')
        await renderExpenses(trip)

      } catch (error) {
        console.error('Edit expense error:', error)
        errorElement.textContent = error.message || 'Could not update expense.'
      }
    })

  } catch (error) {
    console.error('Load edit expense error:', error)
    showToast(error.message || 'Could not open expense.')
    await renderExpenses(trip)
  }
}

// Save expense and its participant shares
async function saveExpense(event) {
  event.preventDefault()

  const form = event.currentTarget
  const button = form.querySelector('button[type="submit"]')
  const errorBox = document.querySelector('#expense-error')

  errorBox.textContent = ''

  const formData = new FormData(form)

  const title = formData.get('title').trim()
  const amountRupees = Number(formData.get('amount'))
  const amountPaise = Math.round(amountRupees * 100)
  const category = formData.get('category')
  const expenseDate = formData.get('expense_date')
  const paidBy = formData.get('paid_by')
  const splitType = formData.get('split_type')

  const selectedIds = [
    ...form.querySelectorAll('input[name="participants"]:checked')
  ].map(input => input.value)

  if (!title || !Number.isFinite(amountPaise) || amountPaise <= 0) {
    errorBox.textContent = 'Enter a valid title and amount.'
    return
  }

  if (!selectedIds.length) {
    errorBox.textContent = 'Select at least one participant.'
    return
  }

  if (!selectedIds.includes(paidBy)) {
    errorBox.textContent = 'The payer must also be selected as a participant.'
    return
  }

  if (!activeTrip.start_date || !activeTrip.end_date ||
      expenseDate < activeTrip.start_date ||
      expenseDate > activeTrip.end_date) {
    errorBox.textContent = 'Choose a date within the trip dates.'
    return
  }

  let shares = []

  if (splitType === 'equal') {
    const base = Math.floor(amountPaise / selectedIds.length)
    const remainder = amountPaise % selectedIds.length

    shares = selectedIds.map((userId, index) => ({
      user_id: userId,
      share_paise: base + (index < remainder ? 1 : 0)
    }))

  } else {
    shares = selectedIds.map(userId => {
      const value = Number(formData.get(`exact_${userId}`))

      return {
        user_id: userId,
        share_paise: Math.round(value * 100)
      }
    })

    if (shares.some(share =>
      !Number.isFinite(share.share_paise) ||
      share.share_paise < 0
    )) {
      errorBox.textContent = 'Enter valid amounts for every participant.'
      return
    }

    const sharesTotal = shares.reduce(
      (sum, share) => sum + share.share_paise,
      0
    )

    if (sharesTotal !== amountPaise) {
      errorBox.textContent =
        `Shares must total ${formatMoney(amountPaise)}. ` +
        `Currently: ${formatMoney(sharesTotal)}.`
      return
    }
  }

  // Confirm that every selected participant was active
  // when this expense was recorded.
  const activeIds = new Set(expenseMembers.map(m => m.user_id))

  if (selectedIds.some(id => !activeIds.has(id))) {
    errorBox.textContent = 'One or more selected members are no longer active.'
    return
  }

  button.disabled = true
  button.textContent = 'Saving expense…'

  let createdExpenseId = null

  try {
    const { data: expense, error } = await supabase
      .from('expenses')
      .insert({
        trip_id: activeTrip.id,
        title,
        amount_paise: amountPaise,
        category,
        paid_by: paidBy,
        split_type: splitType,
        expense_date: expenseDate,
        created_by: currentUser.id
      })
      .select()
      .single()

    if (error) throw error

    createdExpenseId = expense.id

    const shareRows = shares.map(share => ({
      expense_id: expense.id,
      user_id: share.user_id,
      share_paise: share.share_paise
    }))

    const { error: shareError } = await supabase
      .from('expense_shares')
      .insert(shareRows)

    if (shareError) throw shareError

    showToast('Expense saved successfully!')

    await renderExpenses(activeTrip)

  } catch (error) {
    // Avoid leaving an expense without its participant shares.
    if (createdExpenseId) {
      const { error: rollbackError } = await supabase
        .from('expenses')
        .delete()
        .eq('id', createdExpenseId)

      if (rollbackError) {
        console.error('Expense rollback failed:', rollbackError)
      }
    }

    errorBox.textContent = error.message

    button.disabled = false
    button.textContent = 'Save expense ↗'
  }
}




async function renderSettlements(trip) {
  app.innerHTML = `
    <section class="settlement-loading">
      <div class="settlement-loader"></div>
      <p>Calculating your trip finances...</p>
    </section>
  `

  try {
    const { data: memberships, error: memberError } = await supabase
      .from('trip_members')
      .select('user_id')
      .eq('trip_id', trip.id)

    if (memberError) throw memberError

    const { data: expenses, error: expenseError } = await supabase
      .from('expenses')
      .select('id, title, amount_paise, paid_by')
      .eq('trip_id', trip.id)

    if (expenseError) throw expenseError

    let shares = []

    if (expenses.length > 0) {
      const expenseIds = expenses.map(expense => expense.id)

      const { data, error } = await supabase
        .from('expense_shares')
        .select('expense_id, user_id, share_paise')
        .in('expense_id', expenseIds)

      if (error) throw error
      shares = data || []
    }

    const balances = {}

    memberships.forEach(member => {
      balances[member.user_id] = 0
    })

    expenses.forEach(expense => {
      if (!(expense.paid_by in balances)) {
        balances[expense.paid_by] = 0
      }

      balances[expense.paid_by] += Number(expense.amount_paise)
    })

    shares.forEach(share => {
      if (!(share.user_id in balances)) {
        balances[share.user_id] = 0
      }

      balances[share.user_id] -= Number(share.share_paise)
    })

    const userIds = Object.keys(balances)
    let nameMap = {}

    if (userIds.length > 0) {
      const { data: profiles, error } = await supabase
        .from('profiles')
        .select('id, display_name')
        .in('id', userIds)

      if (error) throw error

      ;(profiles || []).forEach(profile => {
        nameMap[profile.id] = profile.display_name
      })
    }

    const safeName = value =>
      String(value || 'Traveler').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      })[char])

    const currency = trip.currency || 'INR'

    const people = Object.entries(balances).map(([userId, balance]) => ({
      userId,
      name: nameMap[userId] || 'Traveler',
      balance
    }))

    const creditors = people
      .filter(person => person.balance > 0)
      .map(person => ({ ...person }))

    const debtors = people
      .filter(person => person.balance < 0)
      .map(person => ({ ...person, balance: Math.abs(person.balance) }))

    const transactions = []

    let i = 0
    let j = 0

    while (i < debtors.length && j < creditors.length) {
      const amount = Math.min(
        debtors[i].balance,
        creditors[j].balance
      )

      if (amount > 0) {
        transactions.push({
          from: debtors[i].name,
          to: creditors[j].name,
          amount
        })
      }

      debtors[i].balance -= amount
      creditors[j].balance -= amount

      if (debtors[i].balance === 0) i++
      if (creditors[j].balance === 0) j++
    }

    const totalSpent = expenses.reduce(
      (total, expense) => total + Number(expense.amount_paise),
      0
    )

    const moneyReceived = people
      .filter(person => person.balance > 0)
      .reduce((sum, person) => sum + person.balance, 0)

    const settledCount = people.filter(
      person => person.balance === 0
    ).length

    const getInitials = name =>
      String(name || 'T')
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(part => part[0] || '')
        .join('')
        .toUpperCase()

    app.innerHTML = `
      <section class="settlement-page">

        <div class="settlement-topbar">
          <button class="settlement-back" id="back-to-trip">
            <span>←</span> Back to trip
          </button>

          <span class="settlement-top-label">
            TRIP FINANCES
          </span>
        </div>

        <div class="settlement-hero">

          <div class="settlement-hero-content">
            <span class="settlement-eyebrow">
              ✦ YOUR TRIP FINANCIAL SUMMARY
            </span>

            <h1>Settle up.<br><span>Move on.</span></h1>

            <p>
              All your shared expenses, simplified into
              a clear and fair settlement plan.
            </p>

            <div class="settlement-hero-status">
              <span class="settlement-status-dot"></span>
              ${transactions.length === 0
                ? 'Everyone is all settled'
                : `${transactions.length} payment${transactions.length === 1 ? '' : 's'} needed to settle up`}
            </div>
          </div>

          <div class="settlement-hero-graphic">
            <div class="settlement-orbit orbit-one"></div>
            <div class="settlement-orbit orbit-two"></div>

            <div class="settlement-coin">
              <span>₹</span>
            </div>

            <span class="settlement-float float-one">↗</span>
            <span class="settlement-float float-two">✦</span>
            <span class="settlement-float float-three">₹</span>
          </div>

        </div>

        <div class="settlement-stats">

          <div class="settlement-stat stat-primary">
            <div class="settlement-stat-top">
              <span>Total trip expenses</span>
              <span class="settlement-stat-icon">↗</span>
            </div>

            <h2>${formatMoney(totalSpent, currency)}</h2>
            <p>Combined spending by everyone</p>
          </div>

          <div class="settlement-stat">
            <div class="settlement-stat-top">
              <span>Members involved</span>
              <span class="settlement-stat-icon">♙</span>
            </div>

            <h2>${people.length}</h2>
            <p>Travelers in this summary</p>
          </div>

          <div class="settlement-stat">
            <div class="settlement-stat-top">
              <span>Payments required</span>
              <span class="settlement-stat-icon">⇄</span>
            </div>

            <h2>${transactions.length}</h2>
            <p>To balance everyone's spending</p>
          </div>

        </div>

        <div class="settlement-section-heading">
          <div>
            <span class="settlement-section-kicker">THE BREAKDOWN</span>
            <h2>Everyone's balance</h2>
            <p>See where each traveler stands.</p>
          </div>

          <span class="settlement-member-count">
            ${people.length} MEMBERS
          </span>
        </div>

        <div class="settlement-people-grid">

          ${
            people.length === 0
              ? '<p>No members or expenses found.</p>'
              : people.map((person, index) => {
                  const positive = person.balance > 0
                  const negative = person.balance < 0

                  const status = positive
                    ? 'Gets money back'
                    : negative
                      ? 'Needs to pay'
                      : 'All settled'

                  const statusClass = positive
                    ? 'receives'
                    : negative
                      ? 'owes'
                      : 'settled'

                  return `
                    <div class="settlement-person-card">

                      <div class="settlement-person-left">
                        <div class="settlement-avatar avatar-${index % 4}">
                          ${safeName(getInitials(person.name))}
                        </div>

                        <div class="settlement-person-info">
                          <strong>${safeName(person.name)}</strong>
                          <span class="settlement-person-status ${statusClass}">
                            <i></i>${status}
                          </span>
                        </div>
                      </div>

                      <div class="settlement-person-amount ${statusClass}">
                        <span>${positive ? '+' : negative ? '-' : ''}</span>
                        ${formatMoney(Math.abs(person.balance), currency)}
                      </div>

                    </div>
                  `
                }).join('')
          }

        </div>

        <div class="settlement-section-heading payment-heading">
          <div>
            <span class="settlement-section-kicker">THE FINAL STEP</span>
            <h2>Suggested payments</h2>
            <p>The simplest way to settle everyone's balance.</p>
          </div>

          <span class="settlement-payment-count">
            ${transactions.length} PAYMENTS
          </span>
        </div>

        <div class="settlement-payment-list">

          ${
            transactions.length === 0
              ? `
                <div class="settlement-empty">
                  <div class="settlement-empty-icon">✓</div>
                  <h3>You're all settled!</h3>
                  <p>No outstanding payments. Enjoy the memories.</p>
                </div>
              `
              : transactions.map((transaction, index) => `
                  <div class="settlement-payment-card">

                    <div class="settlement-payment-number">
                      ${String(index + 1).padStart(2, '0')}
                    </div>

                    <div class="settlement-payment-flow">

                      <div class="settlement-payment-person">
                        <div class="settlement-payment-avatar">
                          ${safeName(getInitials(transaction.from))}
                        </div>

                        <div>
                          <span>FROM</span>
                          <strong>${safeName(transaction.from)}</strong>
                        </div>
                      </div>

                      <div class="settlement-payment-arrow">
                        <span>→</span>
                      </div>

                      <div class="settlement-payment-person">
                        <div class="settlement-payment-avatar receiver">
                          ${safeName(getInitials(transaction.to))}
                        </div>

                        <div>
                          <span>TO</span>
                          <strong>${safeName(transaction.to)}</strong>
                        </div>
                      </div>

                    </div>

                    <div class="settlement-payment-amount">
                      <span>PAYMENT AMOUNT</span>
                      <strong>${formatMoney(transaction.amount, currency)}</strong>
                    </div>

                  </div>
                `).join('')
          }

        </div>

        <div class="settlement-footer-note">
          <span>✦</span>
          <p>
            Calculated automatically from your saved trip expenses
            and individual shares.
          </p>
        </div>

      </section>
    `

    document.querySelector('#back-to-trip').addEventListener('click', () => {
      renderTripWorkspace(trip)
    })

  } catch (error) {
    console.error('Settlement error:', error)

    app.innerHTML = `
      <section class="page-section">
        <button class="btn btn-secondary" id="back-to-trip">
          ← Back to trip
        </button>

        <h2>Could not calculate settlements</h2>
        <p>${String(error.message || error)}</p>
      </section>
    `

    document.querySelector('#back-to-trip').addEventListener('click', () => {
      renderTripWorkspace(trip)
    })
  }
}


// --------------------------------------------------
// AUTH STATE LISTENER
// --------------------------------------------------

supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT') {
    currentUser = null
    renderAuth()
  }

  if (event === 'TOKEN_REFRESHED' && session?.user) {
    currentUser = session.user
  }
})

// --------------------------------------------------
// START APPLICATION
// --------------------------------------------------

checkSession()