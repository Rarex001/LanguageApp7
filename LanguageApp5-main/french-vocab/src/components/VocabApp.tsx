'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import styles from './VocabApp.module.css'

interface WordEntry {
  french: string
  english: string
  pos: string
  verified: boolean
  addedAt: number
}

interface TranslationResult {
  translation: string
  wordTranslations: Record<string, string>
  wordPos: Record<string, string>
  original: string
}

const POS_COLORS: Record<string, { bg: string; text: string; label: string }> = {
  noun:        { bg: '#dbeafe', text: '#1e40af', label: 'noun' },
  verb:        { bg: '#dcfce7', text: '#15803d', label: 'verb' },
  adjective:   { bg: '#fef9c3', text: '#854d0e', label: 'adj' },
  adverb:      { bg: '#f3e8ff', text: '#7e22ce', label: 'adv' },
  pronoun:     { bg: '#ffedd5', text: '#c2410c', label: 'pron' },
  conjunction: { bg: '#fce7f3', text: '#9d174d', label: 'conj' },
  preposition: { bg: '#e0f2fe', text: '#0369a1', label: 'prep' },
  unknown:     { bg: 'transparent', text: 'inherit', label: '' },
}

export default function VocabApp() {
  const [tab, setTab] = useState<'translate' | 'bank' | 'browse'>('translate')
  const [input, setInput] = useState('')
  const [result, setResult] = useState<TranslationResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [wordBank, setWordBank] = useState<WordEntry[]>([])
  const [addedWords, setAddedWords] = useState<Set<string>>(new Set())
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [activeSuggestion, setActiveSuggestion] = useState(-1)
  const [hoveredWord, setHoveredWord] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savingWord, setSavingWord] = useState<string | null>(null)
  // Edit modal
  const [editEntry, setEditEntry] = useState<WordEntry | null>(null)
  const [editMeaning, setEditMeaning] = useState('')
  const [editPos, setEditPos] = useState('unknown')

  const suggestTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const saved = localStorage.getItem('french-vocab-bank-v2')
    if (saved) {
      const bank: WordEntry[] = JSON.parse(saved)
      setWordBank(bank)
      setAddedWords(new Set(bank.map((w: WordEntry) => w.french.toLowerCase())))
    }
  }, [])

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (
        dropdownRef.current && !dropdownRef.current.contains(e.target as Node) &&
        inputRef.current && !inputRef.current.contains(e.target as Node)
      ) setShowSuggestions(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && editEntry) setEditEntry(null)
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [editEntry])

  const saveToStorage = (bank: WordEntry[]) => {
    localStorage.setItem('french-vocab-bank-v2', JSON.stringify(bank))
  }

  const fetchSuggestions = useCallback(async (text: string) => {
    const lastWord = text.trim().split(/\s+/).pop() || ''
    if (lastWord.length < 2) { setSuggestions([]); setShowSuggestions(false); return }
    try {
      const res = await fetch(`/api/translate?word=${encodeURIComponent(lastWord)}&mode=suggest`)
      const data = await res.json()
      const suggs: string[] = data.suggestions || []
      setSuggestions(suggs)
      setShowSuggestions(suggs.length > 0)
      setActiveSuggestion(-1)
    } catch { setSuggestions([]) }
  }, [])

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    setInput(val)
    setResult(null)
    if (suggestTimer.current) clearTimeout(suggestTimer.current)
    suggestTimer.current = setTimeout(() => fetchSuggestions(val), 250)
  }

  const handleSuggestionClick = (word: string) => {
    const parts = input.trim().split(/\s+/)
    parts[parts.length - 1] = word
    setInput(parts.join(' '))
    setShowSuggestions(false)
    setSuggestions([])
    setActiveSuggestion(-1)
    inputRef.current?.focus()
  }

  const highlightMatch = (word: string, query: string) => {
    const lastWord = query.trim().split(/\s+/).pop() || ''
    const idx = word.toLowerCase().indexOf(lastWord.toLowerCase())
    if (idx === -1 || !lastWord) return <span>{word}</span>
    return (
      <span>
        {word.slice(0, idx)}
        <strong className={styles.matchBold}>{word.slice(idx, idx + lastWord.length)}</strong>
        {word.slice(idx + lastWord.length)}
      </span>
    )
  }

  const doTranslate = async (text?: string) => {
    const query = (text || input).trim()
    if (!query) return
    setLoading(true)
    setError('')
    setResult(null)
    setShowSuggestions(false)
    try {
      const res = await fetch(`/api/translate?word=${encodeURIComponent(query)}`)
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      setResult(data)
    } catch {
      setError('Translation failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (showSuggestions && suggestions.length > 0) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setActiveSuggestion(i => Math.min(i + 1, suggestions.length - 1)); return }
      if (e.key === 'ArrowUp') { e.preventDefault(); setActiveSuggestion(i => Math.max(i - 1, -1)); return }
      if (e.key === 'Enter' && activeSuggestion >= 0) { e.preventDefault(); handleSuggestionClick(suggestions[activeSuggestion]); return }
    }
    if (e.key === 'Enter') { setShowSuggestions(false); doTranslate() }
    if (e.key === 'Escape') setShowSuggestions(false)
  }

  const validateAndAdd = async (french: string, english: string, pos: string) => {
    const clean = french.replace(/[^a-zA-ZÀ-ÿ'-]/g, '')
    if (!clean) return
    if (addedWords.has(clean.toLowerCase())) { removeWord(clean); return }

    setSavingWord(clean)
    setSaveError(null)

    let verified = true
    try {
      const res = await fetch(`/api/translate?word=${encodeURIComponent(clean)}&mode=validate`)
      const data = await res.json()
      verified = !!data.valid
    } catch { verified = true }

    const entry: WordEntry = { french: clean, english, pos, verified, addedAt: Date.now() }
    const newBank = [...wordBank, entry]
    setWordBank(newBank)
    setAddedWords(new Set([...addedWords, clean.toLowerCase()]))
    saveToStorage(newBank)
    setSavingWord(null)

    if (!verified) {
      setSaveError(`"${clean}" saved but could not be verified in the French dictionary`)
      setTimeout(() => setSaveError(null), 4000)
    }
  }

  const removeWord = (french: string) => {
    const clean = french.replace(/[^a-zA-ZÀ-ÿ'-]/g, '').toLowerCase()
    const newBank = wordBank.filter(w => w.french.toLowerCase() !== clean)
    const newAdded = new Set(addedWords)
    newAdded.delete(clean)
    setWordBank(newBank)
    setAddedWords(newAdded)
    saveToStorage(newBank)
  }

  const openEdit = (entry: WordEntry) => {
    setEditEntry(entry)
    setEditMeaning(entry.english)
    setEditPos(entry.pos)
  }

  const saveEdit = () => {
    if (!editEntry) return
    const newBank = wordBank.map(w =>
      w.french === editEntry.french
        ? { ...w, english: editMeaning.trim() || w.english, pos: editPos, verified: true }
        : w
    )
    setWordBank(newBank)
    saveToStorage(newBank)
    setEditEntry(null)
  }

  const isWordSaved = (word: string) => addedWords.has(word.toLowerCase().replace(/[^a-zA-ZÀ-ÿ'-]/g, ''))

  const renderHighlightedText = () => {
    if (!result) return null
    const tokens = result.original.split(/(\s+|[,\.!?;:«»""()])/)
    return tokens.map((token, i) => {
      if (/^\s+$/.test(token)) return <span key={i}>{token}</span>
      if (/^[,\.!?;:«»""()]$/.test(token)) return <span key={i} className={styles.punct}>{token}</span>
      const clean = token.replace(/[^a-zA-ZÀ-ÿ'-]/g, '')
      if (!clean) return <span key={i}>{token}</span>
      const key = clean.toLowerCase()
      const trans = result.wordTranslations[key]
      const pos = result.wordPos?.[key] || 'unknown'
      const posInfo = POS_COLORS[pos] || POS_COLORS.unknown
      const saved = isWordSaved(token)
      const isSaving = savingWord === clean

      return (
        <span
          key={i}
          className={`${styles.highlightWord} ${saved ? styles.saved : ''} ${isSaving ? styles.saving : ''}`}
          style={!saved ? { background: posInfo.bg, color: posInfo.text } : {}}
          onMouseEnter={() => setHoveredWord(token)}
          onMouseLeave={() => setHoveredWord(null)}
          onClick={() => trans && clean && validateAndAdd(clean, trans, pos)}
        >
          {token}
          {pos !== 'unknown' && !saved && (
            <span className={styles.posBadge} style={{ background: posInfo.bg, color: posInfo.text }}>
              {posInfo.label}
            </span>
          )}
          {hoveredWord === token && (
            <span className={styles.inlineTooltip}>
              {isSaving
                ? 'Checking…'
                : saved
                  ? `✓ ${trans} — click to remove`
                  : trans
                    ? `${trans}${pos !== 'unknown' ? ` · ${pos}` : ''} — click to save`
                    : 'No translation'}
            </span>
          )}
        </span>
      )
    })
  }

  const grouped = wordBank.reduce<Record<string, WordEntry[]>>((acc, w) => {
    const l = w.french[0].toUpperCase()
    if (!acc[l]) acc[l] = []
    acc[l].push(w)
    return acc
  }, {})
  const letters = Object.keys(grouped).sort()
  const pct = Math.min(100, Math.round((wordBank.length / 3000) * 100))

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <div className={styles.logo}>
            <span>🇫🇷</span>
            <span className={styles.logoText}>French Vocab</span>
          </div>
          <nav className={styles.nav}>
            {(['translate', 'bank', 'browse'] as const).map(t => (
              <button key={t} className={`${styles.navBtn} ${tab === t ? styles.navActive : ''}`} onClick={() => setTab(t)}>
                {t === 'translate' ? 'Translate' : t === 'bank' ? 'Word bank' : 'Browse A–Z'}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className={styles.main}>

        {/* POS legend */}
        {tab === 'translate' && (
          <div className={styles.posLegend}>
            {Object.entries(POS_COLORS).filter(([k]) => k !== 'unknown').map(([k, v]) => (
              <span key={k} className={styles.posLegendItem} style={{ background: v.bg, color: v.text }}>
                {v.label}
              </span>
            ))}
          </div>
        )}

        {tab === 'translate' && (
          <div className={styles.translateLayout}>
            <div className={styles.panel}>
              <div className={styles.panelLabel}>🇫🇷 French</div>
              <div className={styles.inputWrap}>
                <input
                  ref={inputRef}
                  className={styles.searchInput}
                  value={input}
                  onChange={handleInputChange}
                  onKeyDown={handleKeyDown}
                  onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
                  placeholder="Type a French word or sentence…"
                  autoComplete="off"
                  spellCheck={false}
                />
                {input && (
                  <button className={styles.clearBtn} onClick={() => { setInput(''); setResult(null); setSuggestions([]); setShowSuggestions(false); inputRef.current?.focus() }} aria-label="Clear">✕</button>
                )}
                <button className={styles.searchBtn} onClick={() => doTranslate()} disabled={loading || !input.trim()} aria-label="Translate">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
                </button>

                {showSuggestions && suggestions.length > 0 && (
                  <div ref={dropdownRef} className={styles.dropdown} role="listbox">
                    <div className={styles.dropdownHeader}>🇫🇷 French suggestions</div>
                    {suggestions.map((w, i) => (
                      <button
                        key={i}
                        className={`${styles.dropdownItem} ${activeSuggestion === i ? styles.dropdownActive : ''}`}
                        onClick={() => handleSuggestionClick(w)}
                        role="option"
                        aria-selected={activeSuggestion === i}
                      >
                        <span className={styles.dropdownWord}>{highlightMatch(w, input)}</span>
                        {isWordSaved(w) && <span className={styles.savedBadge}>saved</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <p className={styles.inputHint}>↑↓ navigate · Enter translate</p>
            </div>

            <div className={styles.panel}>
              <div className={styles.panelLabel}>🇬🇧 English</div>
              {!result && !loading && !error && <div className={styles.placeholder}>Translation will appear here</div>}
              {loading && <div className={styles.placeholder}><span className={styles.spinner} /> Translating…</div>}
              {error && <div className={styles.errorMsg}>{error}</div>}
              {result && (
                <>
                  <div className={styles.translationMain}>{result.translation}</div>
                  <div className={styles.divider} />
                  <div className={styles.highlightLabel}>Hover a word · click to save or remove</div>
                  <div className={styles.highlighted}>{renderHighlightedText()}</div>
                  {saveError && <div className={styles.saveErrorMsg}>⚠ {saveError}</div>}
                </>
              )}
            </div>
          </div>
        )}

        {tab === 'bank' && (
          <div>
            <div className={styles.statsRow}>
              <div className={styles.statCard}>
                <div className={styles.statNum}>{wordBank.length}</div>
                <div className={styles.statLabel}>Words saved</div>
              </div>
              <div className={styles.statCard} style={{ flex: 2 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <div className={styles.statLabel}>Progress toward 3,000 common French words</div>
                  <div className={styles.statNum} style={{ fontSize: 16 }}>{pct}%</div>
                </div>
                <div className={styles.progressTrack}>
                  <div className={styles.progressFill} style={{ width: `${pct}%` }} />
                </div>
              </div>
            </div>
            {wordBank.length === 0 ? (
              <div className={styles.empty}>No words yet — go to Translate and click words to save them.</div>
            ) : (
              <div className={styles.wordList}>
                <div className={styles.wordListHeader}>
                  <span>French</span>
                  <span>English</span>
                  <span>Type</span>
                  <span></span>
                </div>
                {[...wordBank].sort((a, b) => a.french.localeCompare(b.french)).map(w => {
                  const posInfo = POS_COLORS[w.pos] || POS_COLORS.unknown
                  return (
                    <div key={w.french} className={`${styles.wordRow} ${!w.verified ? styles.unverified : ''}`}>
                      <span className={styles.wordFr}>{w.french}</span>
                      <span className={styles.wordEn}>{w.english}</span>
                      <span className={styles.wordPos}>
                        {w.pos !== 'unknown' && (
                          <span className={styles.posPill} style={{ background: posInfo.bg, color: posInfo.text }}>
                            {posInfo.label}
                          </span>
                        )}
                      </span>
                      <div className={styles.wordActions}>
                        <button className={styles.editBtn} onClick={() => openEdit(w)} title="Edit meaning">✎</button>
                        <button className={styles.removeBtn} onClick={() => removeWord(w.french)} aria-label="Remove">✕</button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'browse' && (
          <div>
            {wordBank.length === 0 ? (
              <div className={styles.empty}>Your word bank is empty — save some words first!</div>
            ) : (
              letters.map(letter => (
                <div key={letter} className={styles.letterGroup}>
                  <div className={styles.letterHeader}>{letter}</div>
                  <div className={styles.pillsWrap}>
                    {grouped[letter].sort((a, b) => a.french.localeCompare(b.french)).map(w => {
                      const posInfo = POS_COLORS[w.pos] || POS_COLORS.unknown
                      return (
                        <div key={w.french} className={`${styles.pill} ${!w.verified ? styles.pillUnverified : ''}`}
                          style={w.verified && w.pos !== 'unknown' ? { background: posInfo.bg, borderColor: posInfo.bg } : {}}>
                          <span className={styles.pillWord} style={w.verified && w.pos !== 'unknown' ? { color: posInfo.text } : {}}>{w.french}</span>
                          <span className={styles.pillTooltip}>{w.english}{w.pos !== 'unknown' ? ` · ${w.pos}` : ''}</span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </main>

      {/* Edit modal */}
      {editEntry && (
        <div className={styles.modalOverlay} onClick={e => e.target === e.currentTarget && setEditEntry(null)}>
          <div className={styles.modal}>
            <div className={styles.modalHeader}>
              <span className={styles.modalTitle}>Edit — <strong>{editEntry.french}</strong></span>
              <button className={styles.modalClose} onClick={() => setEditEntry(null)}>✕</button>
            </div>
            <div className={styles.modalBody}>
              <label className={styles.modalLabel}>English meaning</label>
              <input
                className={styles.modalInput}
                value={editMeaning}
                onChange={e => setEditMeaning(e.target.value)}
                placeholder="Enter correct translation…"
                autoFocus
                onKeyDown={e => e.key === 'Enter' && saveEdit()}
              />
              <label className={styles.modalLabel} style={{ marginTop: 14 }}>Part of speech</label>
              <div className={styles.posGrid}>
                {Object.entries(POS_COLORS).map(([k, v]) => (
                  <button
                    key={k}
                    className={`${styles.posOption} ${editPos === k ? styles.posSelected : ''}`}
                    style={editPos === k ? { background: v.bg, color: v.text, borderColor: v.text } : {}}
                    onClick={() => setEditPos(k)}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>
            <div className={styles.modalFooter}>
              <button className={styles.modalCancel} onClick={() => setEditEntry(null)}>Cancel</button>
              <button className={styles.modalSave} onClick={saveEdit}>Save changes</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
