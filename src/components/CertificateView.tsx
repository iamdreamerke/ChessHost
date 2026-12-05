import { forwardRef } from 'react'

export type Category = 'first' | 'second' | 'third' | 'participant'

export const CERT: Record<Category, { label: string }> = {
  first: { label: '1st place' },
  second: { label: '2nd place' },
  third: { label: '3rd place' },
  participant: { label: 'Participant' },
}

export const categoryForRank = (rank: number): Category =>
  rank === 1 ? 'first' : rank === 2 ? 'second' : rank === 3 ? 'third' : 'participant'


interface Props {
  name: string
  category: Category
  event: string
  date: string
  director: string
  code: string
}

const CertificateView = forwardRef<HTMLDivElement, Props>(({ name, category, event, date, director, code }, ref) => {
  const nameSize = name.length > 30 ? 52 : name.length > 22 ? 64 : 82
  const background = `/certificates/${category}.png`
  return (
    <div ref={ref} className="cert cert-template" style={{ backgroundImage: `url(${background})` }}>
      {/* Cover only the placeholder text printed on the certificate artwork. */}
      <div className="cert-template-name-cover" />
      <div className="cert-template-desc-cover" />
      <div className="cert-template-footer-cover" />
      <div className="cert-template-name" style={{ fontSize: nameSize }}>{name}</div>
      <div className="cert-template-desc">
        For outstanding performance in {event} and demonstrating exceptional skill, strategy and sportsmanship.
      </div>
      <div className="cert-template-date">{date}</div>
      <div className="cert-template-signature">{director}</div>
      <div className="cert-code">{code}</div>
    </div>
  )
})
export default CertificateView
 




