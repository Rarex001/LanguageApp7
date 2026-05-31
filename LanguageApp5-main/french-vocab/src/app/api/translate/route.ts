import { NextRequest, NextResponse } from 'next/server'

export async function GET(req: NextRequest) {
  const word = req.nextUrl.searchParams.get('word')
  const mode = req.nextUrl.searchParams.get('mode') || 'translate'

  if (!word) return NextResponse.json({ error: 'No word provided' }, { status: 400 })

  // Autocomplete — French words only
  if (mode === 'suggest') {
    try {
      const lastWord = word.trim().split(/\s+/).pop() || ''
      const res = await fetch(`https://api.datamuse.com/words?sp=${encodeURIComponent(lastWord)}*&v=fr&max=8`)
      const words: { word: string; score: number }[] = await res.json()
      return NextResponse.json({ suggestions: words.map(w => w.word) })
    } catch {
      return NextResponse.json({ suggestions: [] })
    }
  }

  // Validate single word in French dictionary
  if (mode === 'validate') {
    try {
      const res = await fetch(`https://api.datamuse.com/words?sp=${encodeURIComponent(word)}&v=fr&max=10`)
      const words: { word: string }[] = await res.json()
      const valid = words.some(w => w.word.toLowerCase() === word.toLowerCase())
      return NextResponse.json({ valid })
    } catch {
      return NextResponse.json({ valid: false })
    }
  }

  // Full translation with per-word POS tagging via MyMemory + Datamuse
  try {
    const res = await fetch(
      `https://api.mymemory.translated.net/get?q=${encodeURIComponent(word)}&langpair=fr|en`
    )
    const data = await res.json()
    const translation = data.responseData?.translatedText || ''

    const tokens = word.trim().split(/\s+/)
    const wordTranslations: Record<string, string> = {}
    const wordPos: Record<string, string> = {}

    // POS tag map from Datamuse tags
    const posMap: Record<string, string> = {
      n: 'noun', v: 'verb', adj: 'adjective', adv: 'adverb',
      u: 'unknown', p: 'pronoun', conj: 'conjunction', prep: 'preposition'
    }

    await Promise.all(
      tokens.map(async (w) => {
        const clean = w.replace(/[^a-zA-ZÀ-ÿ'-]/g, '')
        if (!clean) return
        const key = clean.toLowerCase()
        try {
          // Get translation
          const tr = await fetch(
            `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean)}&langpair=fr|en`
          )
          const td = await tr.json()
          wordTranslations[key] = td.responseData?.translatedText || clean

          // Get POS from Datamuse French
          const pr = await fetch(
            `https://api.datamuse.com/words?sp=${encodeURIComponent(clean)}&v=fr&md=p&max=1`
          )
          const pd: { word: string; tags?: string[] }[] = await pr.json()
          if (pd.length > 0 && pd[0].tags) {
            const posTag = pd[0].tags.find(t => posMap[t])
            wordPos[key] = posTag ? posMap[posTag] : 'unknown'
          } else {
            wordPos[key] = 'unknown'
          }
        } catch {
          wordTranslations[key] = clean
          wordPos[key] = 'unknown'
        }
      })
    )

    return NextResponse.json({ translation, wordTranslations, wordPos, original: word })
  } catch {
    return NextResponse.json({ error: 'Translation failed' }, { status: 500 })
  }
}
