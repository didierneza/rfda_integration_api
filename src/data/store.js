const { sha256 } = require('../utils/hash');

/**
 * In-memory store standing in for D-RNEC's real database (Postgres, etc).
 * Swap the objects below for real repositories when wiring this up for
 * production -- the route layer only depends on the method shapes here.
 */

const applications = new Map(); // key: rnec_reference
const referenceIndex = new Map(); // rfda_reference -> rnec_reference
const documents = new Map(); // key: `${rnec_reference}:${documentId}`
const consentRequests = new Map(); // key: request_id
const accessGrants = new Map(); // key: access_grant token
const decisions = new Map(); // key: rnec_reference -> array of versions
const certificates = new Map(); // key: certificate_number
const certificateByReference = new Map(); // rnec_reference -> certificate_number
const reports = new Map(); // key: report_id
const reportsByApplication = new Map(); // rnec_reference -> [report_id]
const idempotencyCache = new Map(); // key: `${route}:${idempotency_key}` -> stored response

function seed() {
  const rnecRef = 'RNEC/2026/070';
  const rfdaRef = 'RW-CTA-2026-0123';

  applications.set(rnecRef, {
    rnec_reference: rnecRef,
    rfda_reference: rfdaRef,
    status: 'approved',
    submission_type: 'new',
    title: 'A Phase III Study of Investigational Antimalarial X in Adults',
    study_type: 'clinical_trial',
    principal_investigator: {
      name: 'Dr. Jane Uwase',
      institution: 'CHUK',
      email: 'j.uwase@chuk.rw',
      phone: '+250788000111'
    },
    sponsor: 'Global Health Sponsor Ltd.',
    sample_size: 480,
    study_sites: ['CHUK', 'King Faisal Hospital'],
    ethical_clearance: {
      status: 'active',
      certificate_number: 'RNEC-CERT-2026-0070',
      expires_at: '2027-01-15T00:00:00Z'
    },
    documents: [
      {
        id: 'doc-protocol-001',
        type: 'protocol',
        file_name: 'protocol.pdf',
        sha256: sha256('placeholder-protocol-bytes-v3'),
        download_url: '/applications/RNEC%2F2026%2F070/documents/doc-protocol-001'
      }
    ]
  });
  referenceIndex.set(rfdaRef, rnecRef);

  documents.set(`${rnecRef}:doc-protocol-001`, {
    id: 'doc-protocol-001',
    contentType: 'application/pdf',
    bytes: Buffer.from('placeholder-protocol-bytes-v3')
  });
}
seed();

function findApplicationByAnyReference(reference) {
  if (applications.has(reference)) return applications.get(reference);
  const rnecRef = referenceIndex.get(reference);
  return rnecRef ? applications.get(rnecRef) : undefined;
}

module.exports = {
  applications,
  referenceIndex,
  documents,
  consentRequests,
  accessGrants,
  decisions,
  certificates,
  certificateByReference,
  reports,
  reportsByApplication,
  idempotencyCache,
  findApplicationByAnyReference
};
