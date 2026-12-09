import { expect, it } from 'vitest';
import { exportBrief } from './exportBrief';
import { FIXTURES, MockProvider, runPipeline } from './index';

it('exports only unchanged confirmed facts and labels edited drafts unconfirmed', async () => {
  const result = await runPipeline(new MockProvider(), FIXTURES[1].input);
  const fields = result.brief.sections.flatMap(s => s.fields);
  const first = fields.find(f => f.status === 'confirmed')!;
  const output = exportBrief(result.brief, { [first.key]: '<script>Invented</script>\n# heading' }, result.clientMessage);
  expect(output).toContain('**' + first.label + ':** To be confirmed');
  expect(output).toContain('User draft (unconfirmed): &lt;script&gt;Invented&lt;/script&gt;');
  expect(output).not.toContain('<script>');
  expect(output).toContain('## Ranked questions');
  expect(output).toContain('## Ready-to-send client message');
  expect(output).toContain(fields.filter(f => f.status === 'confirmed')[1].value);
  expect(output).toContain('To be confirmed');
});
