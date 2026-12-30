import { sendMail } from './send-mail'
import { WpPost } from './fetcher'
import { buildEmailHtml } from './email-template'
import { CATEGORY_NAME } from './categories'

export async function sendConcursosEmail(
  posts: WpPost[],
  to: string,
  categoryDepts: number[],
  categoryLevels: number[]
): Promise<void> {
  const deptNames = categoryDepts.map((id) => CATEGORY_NAME[id] ?? id).join(', ')
  const levelNames = categoryLevels.map((id) => CATEGORY_NAME[id] ?? id).join(', ')
  const filterSummary = [deptNames && `Depto: ${deptNames}`, levelNames && `Nivel: ${levelNames}`]
    .filter(Boolean)
    .join(' · ')

  const count = posts.length
  const subject = `🎓 ${count} nuevo${count !== 1 ? 's' : ''} concurso${count !== 1 ? 's' : ''} — CGE Entre Ríos`

  await sendMail({
    fromName: 'Monitor CGE',
    to,
    subject,
    html: buildEmailHtml(posts, filterSummary),
  })
}
