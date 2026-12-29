const PDFDocument = require('pdfkit');

function addSectionHeading(doc, title) {
  doc.moveDown(0.7);
  if (doc.y > 700) doc.addPage();
  doc.fontSize(13).font('Helvetica-Bold').fillColor('#1E293B').text(title);
  doc.moveTo(doc.page.margins.left, doc.y + 2)
    .lineTo(doc.page.width - doc.page.margins.right, doc.y + 2)
    .strokeColor('#CBD5E1')
    .lineWidth(0.75)
    .stroke();
  doc.moveDown(0.4);
  doc.fontSize(10).font('Helvetica').fillColor('#0F172A');
}

function addBulletList(doc, items, emptyText) {
  if (!items || items.length === 0) {
    doc.fillColor('#64748B').text(emptyText).fillColor('#0F172A');
    return;
  }
  for (const item of items) {
    if (doc.y > 720) doc.addPage();
    doc.text(`•  ${item}`, { indent: 10, lineGap: 2 });
    doc.moveDown(0.25);
  }
}

/**
 * Generates a PDF buffer for an Investigation document.
 * @param {object} inv Investigation record
 * @returns {Promise<Buffer>}
 */
function generateInvestigationPdf(inv) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4', bufferPages: true });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const r = inv.reportData || {};
    const created = inv.createdAt ? new Date(inv.createdAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : 'N/A';

    // Header banner
    doc.fontSize(18).font('Helvetica-Bold').fillColor('#0F172A').text('Smart Root Discovery');
    doc.fontSize(12).font('Helvetica').fillColor('#475569').text('Incident Investigation Report');
    doc.moveDown(0.5);

    // Metadata box
    doc.fontSize(9.5).fillColor('#334155');
    doc.text(`Investigation ID: ${inv.investigationId || 'N/A'}`);
    doc.text(`Generated: ${created}   |   Report Mode: ${inv.reportMode || 'Template'}   |   Match Status: ${inv.matchStatus || 'N/A'}`);
    doc.text(`Submitted Problem: ${inv.title || 'N/A'}`);
    doc.text(`Category: ${inv.category || 'N/A'}${inv.technologies?.length ? `   |   Technologies: ${inv.technologies.join(', ')}` : ''}`);

    if (inv.reportNote) {
      doc.moveDown(0.4);
      doc.font('Helvetica-Oblique').fillColor('#92400E').text(`Note: ${inv.reportNote}`).font('Helvetica').fillColor('#0F172A');
    }

    if (!inv.reportData && inv.generatedReport) {
      addSectionHeading(doc, 'Investigation Report');
      doc.text(inv.generatedReport, { lineGap: 2 });
    } else {
      addSectionHeading(doc, 'A. Problem Summary');
      doc.text(r.problemSummary || inv.description || 'N/A', { lineGap: 2 });

      if (r.actualSymptoms?.length) {
        addSectionHeading(doc, 'B. Actual Symptoms (Confirmed from Submission)');
        addBulletList(doc, r.actualSymptoms, 'None recorded.');
      }

      if (r.errorAnalysis) {
        addSectionHeading(doc, 'C. Error Analysis');
        doc.text(r.errorAnalysis.summary || 'N/A', { lineGap: 2 });
        if (r.errorAnalysis.errorMessage) {
          doc.moveDown(0.25);
          doc.font('Courier').fontSize(8.5).fillColor('#334155').text(r.errorAnalysis.errorMessage, { indent: 8 });
          doc.font('Helvetica').fontSize(10).fillColor('#0F172A');
        }
      }

      addSectionHeading(doc, 'D. Matching Historical Incidents & Similarity Scores');
      doc.text(r.matchingSummary || 'N/A', { lineGap: 2 });
      doc.moveDown(0.35);
      const related = r.relatedIncidents || [];
      if (related.length === 0) {
        doc.fillColor('#64748B').text('No related historical incidents met the similarity threshold.').fillColor('#0F172A');
      } else {
        for (const m of related) {
          if (doc.y > 700) doc.addPage();
          doc.font('Helvetica-Bold').text(`${m.incidentId} (${m.score}/100, ${m.relevance || 'Low'} relevance) — ${m.title}`);
          doc.font('Helvetica').text(`Resolution: ${m.resolution || 'Not recorded.'}`, { indent: 12, lineGap: 1.5 });
          if (m.matchedTerms?.length) {
            doc.fillColor('#64748B').fontSize(9).text(`Shared keywords: ${m.matchedTerms.join(', ')}`, { indent: 12 });
            doc.fillColor('#0F172A').fontSize(10);
          }
          doc.moveDown(0.35);
        }
      }

      addSectionHeading(doc, 'E. Evidence-Based Possible Root Causes (Not Confirmed)');
      const causes = (r.possibleRootCauses || []).map(
        (c) => `${c.cause} [Evidence: ${(c.supportingIncidentIds || []).join(', ')}]`
      );
      addBulletList(doc, causes, 'Insufficient historical evidence to suggest a root cause.');

      addSectionHeading(doc, 'F. Recommended Investigation Steps');
      const checks = (r.recommendedChecks || []).map((c) => {
        const tag = c.basis === 'historical' ? 'From history' : c.basis === 'error_signal' ? 'From error' : 'General practice';
        const refs = c.incidentIds?.length ? ` [${c.incidentIds.join(', ')}]` : '';
        return `${c.text} (${tag})${refs}`;
      });
      addBulletList(doc, checks, 'No specific checks listed.');

      addSectionHeading(doc, 'G. Previously Successful Solutions');
      const measures = (r.correctiveMeasures || []).map(
        (m) => `${m.text}${m.incidentIds?.length ? ` [${m.incidentIds.join(', ')}]` : ''}`
      );
      addBulletList(doc, measures, 'None recorded for the matched incidents.');

      if (r.confidenceAssessment) {
        addSectionHeading(doc, 'H. Confidence & Evidence Assessment');
        doc.font('Helvetica-Bold').text(`Confidence Level: ${r.confidenceAssessment.level}`).font('Helvetica');
        doc.text(r.confidenceAssessment.summary || '', { lineGap: 2 });
      }

      addSectionHeading(doc, 'I. Limitations');
      addBulletList(doc, r.limitations || [], 'None.');
    }

    // Add page numbers
    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i++) {
      doc.switchToPage(i);
      doc.fontSize(8.5).fillColor('#94A3B8').text(
        `Smart Root Discovery • ${inv.investigationId || ''} • Page ${i + 1} of ${pages.count}`,
        doc.page.margins.left,
        doc.page.height - 35,
        { align: 'center', width: doc.page.width - doc.page.margins.left - doc.page.margins.right }
      );
    }

    doc.end();
  });
}

module.exports = { generateInvestigationPdf };
