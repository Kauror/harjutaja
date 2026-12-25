import AnalogClockVisual from '@/app/components/AnalogClockVisual';
import { ShapeVisual } from '@/app/components/visuals/CircleVisual';
import { CHILD_PROFILES } from '@/lib/profiles';
import type { Worksheet } from '@/lib/server/worksheet';
import { groupByLayout, type WorksheetItem } from '@/lib/worksheet/items';

// The two printed pages: the exercises, then the answers under the same
// numbers. Sizes are in mm (vanem.css, .ws-*), as they come out on A4.

function Item({ item, number }: { item: WorksheetItem; number: number }) {
  return (
    <li className='ws-item'>
      <span className='ws-number'>{number}.</span>
      <div className='ws-body'>
        {item.clock ? <AnalogClockVisual hour={item.clock.hour} minutes={item.clock.minutes} /> : null}
        {item.picture ? <span className='ws-emoji' aria-hidden>{Array.from({ length: item.picture.count }, (_, index) => <span key={index}>{item.picture?.emoji}</span>)}</span> : null}
        {item.prompt ? <p>{item.prompt}{item.blank === 'inline' ? <> <span className='ws-blank' /> {item.promptEnd}</> : null}</p> : null}
        {item.figure ? <div className='ws-figure'><ShapeVisual question={item.figure} /></div> : null}
        {item.options ? <p className='ws-options'>{item.options.map((option) => <span key={option}>{option}</span>)}</p> : null}
        {item.blank === 'line' ? <p className='ws-line'><span className='ws-blank' />{item.unit}</p> : null}
      </div>
    </li>
  );
}

// Numbering runs through the whole sheet, so an answer is found by number.
function numbered(worksheet: Worksheet) {
  const start = (index: number) => worksheet.sections.slice(0, index).reduce((total, section) => total + section.items.length, 1);
  return worksheet.sections.map((section, index) => ({ section, from: start(index) }));
}

function shortDate(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  return `${day}.${month}.${year}`;
}

export function WorksheetSheets({ worksheet }: { worksheet: Worksheet }) {
  const name = CHILD_PROFILES[worksheet.learner].name;
  const label = `${shortDate(worksheet.date)}, leht ${worksheet.sheet}`;
  const sections = numbered(worksheet);
  return (
    <>
      <article className='ws-sheet' data-learner={worksheet.learner} aria-label='Ülesanded'>
        <header><h2>{name}, tööleht</h2><span>{label}</span></header>
        {sections.map(({ section, from }) => (
          <section key={section.id}>
            <h3>{section.title}</h3>
            <p className='ws-instruction'>{section.instruction}</p>
            {groupByLayout(section.items).map((group) => (
              <ol key={group.layout} className='ws-grid' data-layout={group.layout}>
                {group.items.map((item) => <Item key={item.key} item={item} number={from + section.items.indexOf(item)} />)}
              </ol>
            ))}
          </section>
        ))}
      </article>
      <article className='ws-sheet' data-answers aria-label='Vastused'>
        <header><h2>{name}, vastused</h2><span>{label}</span></header>
        {sections.map(({ section, from }) => (
          <section key={section.id}>
            <h3>{section.title}</h3>
            <ol className='ws-answers'>
              {section.items.map((item, index) => <li key={item.key}><span className='ws-number'>{from + index}.</span> {item.answer}</li>)}
            </ol>
          </section>
        ))}
      </article>
    </>
  );
}
