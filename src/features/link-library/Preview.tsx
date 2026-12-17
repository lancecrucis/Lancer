import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { AtSign, Camera, GitFork, Globe, MessageCircle, Music2, Play, Users } from 'lucide-react'
import { db } from '../../data/db'
import { trustedImage, type Asset, type SavedLink } from './model'

const platformIcons = {
  Instagram: Camera, Facebook: Users, Reddit: MessageCircle, YouTube: Play,
  TikTok: Music2, 'X / Twitter': AtSign, 'Other websites': Globe,
}

function ImageStack({ images, fallback }: { images: { src: string; avatar: boolean }[]; fallback: React.ReactNode }) {
  const [index, setIndex] = useState(0)
  const active = images[index]
  if (!active) return fallback
  return <img src={active.src} alt="" loading="lazy" referrerPolicy="no-referrer"
    className={active.avatar ? 'size-20 rounded-full border border-neutral-200 bg-white object-cover' : 'size-full object-cover'}
    onError={() => setIndex(value => value + 1)} />
}

export function LinkPreview({ entry }: { entry: SavedLink }) {
  const data = entry.data
  const avatar = data.kind === 'github-repo' ? data.repo.avatar : null
  const ids = [...new Set([data.manualImageId, data.artwork?.fileId, avatar?.fileId].filter((id): id is string => !!id))]
  const key = ids.join('|')
  const files = useLiveQuery(() => db.attachments.bulkGet(key ? key.split('|') : []), [key])
  const [cached, setCached] = useState<Record<string, string>>({})

  useEffect(() => {
    const urls: Record<string, string> = {}
    for (const file of files ?? []) {
      if (file && file.recordId === entry.id && !file.deletedAt && file.mime.startsWith('image/')) {
        urls[file.id] = URL.createObjectURL(file.blob)
      }
    }
    setCached(urls)
    return () => { Object.values(urls).forEach(url => URL.revokeObjectURL(url)) }
  }, [files, entry.id])

  const scope = data.kind === 'github-repo' ? 'github' : 'youtube'
  function source(asset: Asset | null) {
    if (!asset) return null
    if (asset.fileId) return cached[asset.fileId] ?? null
    return trustedImage(asset.url, scope)
  }
  const images = [
    { src: data.manualImageId ? cached[data.manualImageId] : null, avatar: false },
    { src: source(data.artwork), avatar: false },
    { src: source(avatar), avatar: true },
  ].filter((item): item is { src: string; avatar: boolean } => Boolean(item.src))
  const Icon = data.kind === 'github-repo' ? GitFork : platformIcons[data.platform] ?? Globe
  const label = data.kind === 'github-repo' ? data.repo.owner + '/' + data.repo.name : data.platform

  return <div className="grid aspect-[16/7] min-w-0 place-items-center overflow-hidden bg-neutral-100"
    aria-label={label + ' preview'}>
    <ImageStack key={images.map(item => item.src).join('|')} images={images} fallback={
      <span data-preview="placeholder" className="flex max-w-full flex-col items-center gap-2 px-3 text-center text-sm font-medium text-neutral-600">
        <Icon size={25} aria-hidden="true" />
        <span className="max-w-full break-all">{label}</span>
      </span>
    } />
  </div>
}

