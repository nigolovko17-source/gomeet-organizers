// Adapted from the December GoMeet Web editor preview.
import { createEntryFixture, eventIds } from './entry-fixture.js?v=b6a261c1c3cc';
import { eventAssets } from './event-assets.js';

const randomUUID = () => crypto.randomUUID();

const hours = 60 * 60 * 1000;
const draftId = 'c0d0e000-2010-4000-8000-000000000014';
const orderId = 'c0d0e000-2010-4000-8000-000000000021';
const draftCaps = { saveDraft: true, publish: false, seatSales: false };
const hallLimits = {
  schema: 'hall-limits/1', maxObjects: 100, maxCategories: 100, maxCells: 5000,
  maxAssignments: 5100, maxNameCodePoints: 200, maxTicketIdCodePoints: 200,
  maxRows: 30, maxSeatsPerRow: 40, minCoordinate: -100000, maxCoordinate: 100000,
  minRotation: -180, maxRotation: 180, minRowGap: 18, maxRowGap: 70, minSeatGap: 18,
  maxSeatGap: 50, minCurve: -70, maxCurve: 100, minWidth: 30, maxWidth: 800,
  minHeight: 20, maxHeight: 500, minRadius: 0, maxRadius: 100,
  maxStandingCapacity: 10000, maxMoneyDigits: 30, maxIntentJsonbBytes: 8388608,
  maxRequestJsonbBytes: 8500000, byteMeasure: 'UTF8 PostgreSQL jsonb::text',
};

export function createFixture() {
  const base = createEntryFixture();
  const actorId = base.session.user.id;
  const dates = Date.now();
  const saleMinute = dates - dates % 60_000;
  const iso = offset => new Date(dates + offset * hours).toISOString();
  const saleAt = offset => new Date(saleMinute + offset * hours).toISOString();
  const at = iso(0);
  const send = (body, status = 200) => ({ body, status });
  const refresh = (url, method, body, headers) => base.respond(url, method, body, headers);
  const readStatus = () => refresh(new URL('http://localhost/rest/v1/rpc/organizer_onboarding_own_status_v1'), 'POST', {}, {}).body;
  const { identity } = readStatus();
  const policy = { releaseId: identity.contextId, versions: { UA: 'UA-fixture', OF: 'OF-fixture', PD: 'PD-fixture' } };
  let age = { contract: 'account-age/1', actorId, identity, birthDate: '2000-05-21', revision: 1,
    guardianAssertion: false, recordedAt: at, policy };
  let ageReceipt;
  let savedProfile = { name: 'Студия «Полночь»', username: 'preview_studio', bio: '', pinned_badges: null };
  const workspaces = new Map([[draftId, {
    contract: 'event-workspace/2', workspaceId: draftId, ownerId: actorId, version: 1,
    status: 'draft', createdAt: at, updatedAt: at, capabilities: draftCaps,
    payload: {
      details: { title: 'Ночной сеанс', description: 'Музыка и свет в небольшом зале. Начинаем вечером.',
        startsAt: iso(96), endsAt: iso(100), timeZone: 'Europe/Moscow', venueId: null,
        city: 'Новосибирск', venueName: 'Студия «Полночь»', address: 'Красный проспект, 25', ageLimit: '18+', categoryId: '' },
      tickets: [
        { id: randomUUID(), name: 'Входной', priceMinor: 120000, quantity: 60, unlimited: false },
        { id: randomUUID(), name: 'Балкон', priceMinor: 180000, quantity: 20, unlimited: false,
          saleFrom: saleAt(48), saleTo: saleAt(96) },
      ],
      media: { cover: null, photos: [] }, plan: null,
    },
  }]]);
  const operations = new Map();
  const halls = new Map();
  const photos = new Map(
    ['no-sleep-club', 'midas-room-crowd', 'midas-room-dance'].map(name => [randomUUID(), eventAssets[name]]),
  );
  const eventCovers = new Map([
    [eventIds.main, eventAssets['cocktail-light'].url],
    [eventIds.prior, eventAssets['no-sleep-club'].url],
    [eventIds.empty, eventAssets['opera-night'].url],
  ]);
  const gallery = new Map([[draftId, { version: 1, ids: [...photos.keys()] }]]);

  function workspace(query) {
    const prior = workspaces.get(query.workspaceId);
    if (query.method === 'list') return send([...workspaces.values()].map(({ payload, ...entry }) => ({ ...entry, title: payload.details.title })));
    if (query.method === 'read') return prior ? send({ ...prior, contract: query.contract }) : send({ code: 'PREVIEW_DRAFT_UNKNOWN' }, 404);
    if (query.method === 'reconcile') return send(operations.get(query.operationId) ?? { outcome: 'unknown', receipt: null, projection: null });
    if (query.method === 'save' && operations.has(query.operationId)) return send(operations.get(query.operationId));
    if (query.method !== 'save' || query.expectedVersion !== (prior?.version ?? 0)) return send({ code: 'PREVIEW_DRAFT_CHANGED' }, 409);
    const version = query.expectedVersion + 1;
    const projection = { contract: query.contract, workspaceId: query.workspaceId, ownerId: actorId, version,
      status: 'draft', payload: query.payload, createdAt: prior?.createdAt ?? at, updatedAt: new Date().toISOString(), capabilities: draftCaps };
    const receipt = { operationId: query.operationId, workspaceId: query.workspaceId, ownerId: actorId, action: 'save',
      expectedVersion: query.expectedVersion, version, appliedAt: projection.updatedAt, payload: query.payload };
    workspaces.set(query.workspaceId, projection);
    const result = { outcome: 'applied', receipt, projection };
    operations.set(query.operationId, result);
    return send(result);
  }

  function galleryRequest(query) {
    const id = query.resource?.id;
    let { version, ids } = gallery.get(id) ?? { version: 0, ids: [] };
    const projection = () => ({ contract: 'event-gallery/1', resource: query.resource, ownerId: actorId, version,
      coverAssetId: ids[0] ?? null, photoAssetIds: ids.slice(1), updatedAt: version ? at : null,
      limits: { photos: 15, maxBytes: 6291456, mimeTypes: ['image/jpeg', 'image/png', 'image/webp'] } });
    if (query.method === 'read') return send(projection());
    if (query.method === 'read_asset' && photos.has(query.assetId) && ids.includes(query.assetId)) {
      return send({ assetId: query.assetId, resource: query.resource, ownerId: actorId, version: 1, state: 'ready',
        bucket: 'event-media-v1', path: `${actorId}/${query.assetId}/original.jpg`, mime: 'image/jpeg',
        byteLength: photos.get(query.assetId).bytes, contentVerification: 'storage_metadata', objectPresent: true, objectVerified: true });
    }
    if (query.method === 'reconcile') return send(operations.get(query.operationId) ?? { outcome: 'unknown' });
    if (query.method === 'command' && query.intent?.action === 'replace' && query.intent.expectedVersion === version) {
      const next = [query.intent.coverAssetId, ...query.intent.photoAssetIds].filter(Boolean);
      if (next.some(photo => !ids.includes(photo))) return send({ code: 'PREVIEW_PHOTO_UNKNOWN' }, 409);
      ids = next;
      version++;
      gallery.set(id, { version, ids });
      const result = { outcome: 'applied', receipt: { operationId: query.operationId, resource: query.resource, ownerId: actorId,
        action: 'replace', outcome: 'applied', appliedAt: at, intent: query.intent, result: projection() } };
      operations.set(query.operationId, result);
      return send(result);
    }
    return send({ code: 'PREVIEW_GALLERY_UNBOUND' }, 404);
  }

  function hall(query) {
    const prior = halls.get(query.workspaceId);
    const draft = workspaces.get(query.workspaceId);
    if (!draft) return send({ code: 'PREVIEW_DRAFT_UNKNOWN' }, 404);
    const projection = current => ({ contract: 'hall-workspace/1', workspaceId: query.workspaceId, ownerId: actorId,
      workspaceVersion: draft.version, hallRevision: current?.hallRevision ?? 0,
      intent: current?.intent ?? null, updatedAt: current?.appliedAt ?? null, limits: hallLimits,
      validation: { issues: [], commercialReady: false },
      capabilities: { saveIntent: true, materialize: false, publish: false, seatSales: false, createHold: false } });
    if (query.method === 'read') return send(projection(prior));
    if (query.method === 'reconcile') return send(operations.get(query.operationId) ?? { outcome: 'unknown' });
    if (query.method !== 'save' || query.expectedHallRevision !== (prior?.hallRevision ?? 0) || query.expectedWorkspaceVersion !== draft.version) return send({ code: 'PREVIEW_HALL_CHANGED' }, 409);
    const receipt = { operationId: query.operationId, workspaceId: query.workspaceId, ownerId: actorId, action: 'save',
      expectedWorkspaceVersion: draft.version, expectedHallRevision: query.expectedHallRevision,
      hallRevision: query.expectedHallRevision + 1, appliedAt: at, intent: query.intent };
    halls.set(query.workspaceId, receipt);
    const result = { outcome: 'applied', receipt, projection: projection(receipt) };
    operations.set(query.operationId, result);
    return send(result);
  }

  function publicEvent(eventId) {
    return eventCovers.has(eventId) ? refresh(new URL(`/rest/v1/events?id=eq.${eventId}`, location.origin), 'GET', null, { accept: 'application/vnd.pgrst.object+json' }).body : null;
  }

  function editorRead(eventId) {
    const event = publicEvent(eventId);
    if (!event) return send(null);
    const seed = workspaces.get(draftId).payload.details;
    return send({
      contract: 'event-editor/1', eventId, workspaceId: eventId, ownerId: actorId,
      version: 1, status: 'published', publicationId: null,
      startsAt: event.starts_at, endsAt: event.ends_at,
      intent: { guestList: true, payload: {
        details: { ...seed, title: event.title, startsAt: event.starts_at, endsAt: event.ends_at },
        tickets: [], media: { cover: null, photos: [] }, plan: null,
      } },
      capabilities: { save: false, changeTickets: false, withdraw: false },
    });
  }

  function respond(url, method, body, headers) {
    const route = url.pathname;
    const rpc = route.split('/rpc/')[1];
    const query = body?.p_request;
    if (query?.identity && query.identity.actorId !== actorId) return send({ code: 'PREVIEW_OWNER_MISMATCH' }, 403);
    if (route.startsWith('/storage/v1/object/') && method === 'GET') {
      const photo = route.split('/').at(-2);
      if (photos.has(photo)) return { asset: photos.get(photo).url };
    }
    if (route === '/rest/v1/events' && method === 'GET') {
      const data = refresh(url, method, body, headers);
      const fields = { age_limit: '18+', emoji: '♪', palette: 'jazz', is_free: false, price_min: 120000,
        city: 'Новосибирск', venues: { name: 'Студия «Полночь»', lat: null, lng: null } };
      const decorate = event => ({
        ...fields, ...event, cover_url: new URL(eventCovers.get(event.id), location.origin).href,
        description: 'Музыка и свет в небольшом зале. Начинаем вечером.',
        organizer_name: savedProfile.name,
      });
      return { ...data, body: Array.isArray(data.body) ? data.body.map(decorate) : data.body && decorate(data.body) };
    }
    if (route === '/rest/v1/orders' && method === 'GET') {
      const filter = url.searchParams;
      if (filter.get('preview-empty') === '1') return send([]);
      if (filter.has('checked_in_at') || (filter.has('user_id') && filter.get('user_id') !== `eq.${actorId}`)) return send([]);
      const order = { id: orderId, user_id: actorId, event_id: eventIds.empty, ticket_name: 'Входной билет', qty: 1,
        total: 0, code: 'PREVIEW01', created_at: at, checked_in_at: null, checked_in_qty: 0, refunded_ticket_qty: 0,
        status: 'paid', payment_source: 'free', payment_confirmed_at: at };
      return send(headers.accept?.includes('object+json') ? order : [order]);
    }
    if (['event_workspace_v1', 'event_workspace_v2', 'event_workspace_sale_windows_v1'].includes(rpc)) return workspace(query);
    if (rpc === 'event_gallery_v1') return galleryRequest(query);
    if (rpc === 'hall_workspace_v1') return hall(query);
    if (rpc === 'event_web_v1' && query?.method === 'public_event') return send(null);
    if (rpc === 'event_web_v1' && query?.method === 'owner_event') {
      return send(eventCovers.has(query.eventId) ? { eventId: query.eventId, workspaceId: query.eventId } : null);
    }
    if (['event_editor_v1', 'event_editor_sale_windows_v1'].includes(rpc) && query?.method === 'read') {
      return editorRead(query.eventId);
    }
    if (rpc === 'event_web_v1' && query?.method === 'owner') return send({ public: null, access: { registrationApproved: true,
      limitedProfile: true, commercialAdmission: true, testOnly: false, canSubmit: false, reason: 'Демо организатора' } });
    if (rpc === 'event_submit_v1' && query?.method === 'capability') {
      const draft = workspaces.get(query.workspaceId);
      if (draft) return send({ contract: 'event-submit/1', workspaceId: query.workspaceId, ownerId: actorId,
        sourceVersions: { workspace: draft.version, hall: halls.get(query.workspaceId)?.hallRevision ?? 0,
          gallery: gallery.get(query.workspaceId)?.version ?? 0, inventory: 0 },
        access: { canSubmit: false, testOnly: false }, bundle: null, documentsReady: false, available: false,
        reason: 'В демо можно сохранить черновик.' });
    }
    if (rpc === 'account_age_v1') {
      if (query.method === 'read') return send(age);
      if (query.method === 'policy') return send({ contract: 'account-age-policy/1', actorId, identity, policy });
      if (query.method === 'reconcile') return send(ageReceipt ?? { outcome: 'unknown' });
      if (query.method === 'save' && query.expectedRevision === age.revision) {
        age = { ...age, birthDate: query.birthDate, guardianAssertion: query.guardianAssertion, revision: age.revision + 1, recordedAt: at };
        ageReceipt = { contract: 'account-age/1', actorId, operationId: query.operationId, outcome: 'recorded', profile: age };
        return send(ageReceipt);
      }
    }
    if (['my_account_setup_profile', 'my_profile_for_mode'].includes(rpc)) {
      const original = refresh(url, method, body, headers);
      return send(original.body.map(profile => ({ ...profile, ...savedProfile })));
    }
    if (rpc === 'update_my_mode_profile' || rpc === 'update_my_profile') {
      savedProfile = { ...savedProfile, name: body.p_name ?? savedProfile.name, username: body.p_username ?? savedProfile.username,
        bio: body.p_bio ?? savedProfile.bio,
        pinned_badges: Object.hasOwn(body, 'p_pinned_badges') ? body.p_pinned_badges : savedProfile.pinned_badges };
      return send({user_id:actorId, bio:savedProfile.bio, pinned_badges:savedProfile.pinned_badges, interests:body.p_categories ?? []});
    }
    if (rpc === 'my_legacy_achievement_awards_v1') return send([{ badge_id: 'debut', earned_at: at, source_order_id: null }]);
    if (rpc === 'reward_program_status') return send({ badges_active: true, money_active: false, referrals_active: false });
    if (['my_order_service_notices', 'my_order_confirmations', 'my_order_refunds'].includes(rpc)) return send([]);
    return refresh(url, method, body, headers);
  }

  return { ...base, respond };
}
