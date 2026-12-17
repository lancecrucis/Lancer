import { useEffect, useState } from 'react'
import { attachmentPreview, downloadBlob } from '../data/library'
import type { Attachment } from '../data/db'
import { button, Modal } from '../app/ui'
export function AttachmentActions({ file }: { file: Attachment }) {
  const [open, setOpen] = useState(false)
  const [url, setUrl] = useState('')
  const preview = attachmentPreview(file)
  useEffect(() => {
    if (!open) return
    const objectUrl = URL.createObjectURL(file.blob)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [open, file.blob])
  return (
    <>
      {preview && <button className={button} onClick={() => setOpen(true)}>Preview</button>}
      <button className={button} onClick={() => downloadBlob(file.blob, file.name)}>Download</button>
      {open && <Modal title={file.name} close={() => { setOpen(false); setUrl('') }}>
        {url && preview === 'image' && <img src={url} alt={file.name} className="max-h-[60dvh] max-w-full object-contain" />}
        {url && preview === 'audio' && <audio src={url} controls className="w-full" />}
        {url && preview === 'video' && <video src={url} controls className="max-h-[60dvh] w-full" />}
        {url && preview === 'pdf' && <iframe src={url} sandbox="" title={file.name} className="h-[55dvh] w-full" />}
      </Modal>}
    </>
  )
}


