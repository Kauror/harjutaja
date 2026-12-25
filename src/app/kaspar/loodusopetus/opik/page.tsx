import TextbookCourse from '@/app/components/textbook/TextbookCourse';
import { CHILD_TEXTBOOK_COURSE_ID } from '@/app/components/textbook/pages';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Kaspar's "Õpiku õppetükid": the published units of the textbook course.
export default function KasparTextbookPage() {
  return <TextbookCourse scope='child' courseId={CHILD_TEXTBOOK_COURSE_ID} />;
}
