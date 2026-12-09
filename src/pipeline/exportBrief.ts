import type { AssembledBrief } from './types';

// Escape source/user text so it cannot become Markdown structure or embedded HTML.
function literal(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/([\\`*_{}[\]()#+.!|~-])/g, '\\$1').replace(/[\r\n]+/g, ' ');
}

export function exportBrief(brief: AssembledBrief, edits: Record<string, string>, clientMessage: string): string {
  const lines = ['# BriefReady brief', '', 'Created with BriefReady by AdiNcorp.', '', 'Only unchanged Confirmed fields are presented as facts.', ''];
  for (const section of brief.sections) {
    lines.push('## ' + section.title, '');
    for (const field of section.fields) {
      const edited = Object.prototype.hasOwnProperty.call(edits, field.key);
      const value = !edited && field.status === 'confirmed' ? literal(field.value) : 'To be confirmed';
      lines.push('- **' + literal(field.label) + ':** ' + value);
      if (edited) lines.push('  - User draft (unconfirmed): ' + literal(edits[field.key]));
    }
    lines.push('');
  }
  lines.push('## Ranked questions', '');
  brief.questions.forEach((question, i) => lines.push((i + 1) + '. ' + literal(question.finding.clarification_question ?? 'To be confirmed')));
  lines.push('', '## Ready-to-send client message', '');
  lines.push(...clientMessage.split('\n').map(line => '> ' + literal(line)));
  return lines.join('\n') + '\n';
}
