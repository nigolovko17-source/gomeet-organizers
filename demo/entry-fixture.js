// Adapted from the December GoMeet Web entry and summary preview.
const randomUUID = () => crypto.randomUUID();

const eventIds = {
  main: 'c0d0e000-2010-4000-8000-000000000001',
  prior: 'c0d0e000-2010-4000-8000-000000000002',
  empty: 'c0d0e000-2010-4000-8000-000000000003',
};
const ticketCodes = {
  direct: 'unit-v1:' + 'a'.repeat(32),
  external: 'outbound-v1:' + 'c'.repeat(48),
  pending: 'outbound-v1:' + 'd'.repeat(48),
  refunded: 'unit-v1:' + 'b'.repeat(32),
};
const providerId = 'preview-tickets';
const day = 86400_000;
const emptySales = { orders:'0', activeOrders:'0', grossTickets:'0', refundedTickets:'0', activeTickets:'0',
  grossTicketMinor:'0', refundedTicketMinor:'0', netTicketMinor:'0', confirmedAdmissionQty:'0', preservedAttendanceBasisQty:'0' };
// Daily active ticket counts, ending today in Moscow. Each buyer places one order.
const sales = [
  [eventIds.main, 0, [4,7,5,9,10,8,11,14,24,18,31,26,38,47]],
  [eventIds.prior, 8, [6,9,13,9,7,11,16,9,15,12,23,26,27,19]],
  [eventIds.empty, 0, [3,6,2,7,4,8,5]],
];
const moscow = 3 * 3600000;
const midnight = ms => Math.floor((ms + moscow) / day) * day - moscow;
const scope = (id, row) => !id || row.eventId === id;
const totals = rows => ({
  netTicketMinor:sum(rows,'netTicketMinor'), activePaidTickets:sum(rows,'activePaidTickets'),
  activePaidBuyers:sum(rows,'activePaidBuyers'), confirmedRefunds:sum(rows,'confirmedRefunds'),
});

function sum(rows, key) {
  return String(rows.reduce((total, row) => total + Number(row[key]), 0));
}

export function createEntryFixture() {
  const now = Math.floor(Date.now() / 1000);
  const at = new Date(now * 1000).toISOString();
  const actorId = randomUUID(), sessionId = randomUUID(), contextId = randomUUID(), partyId = randomUUID();
  const identity = { actorId, sessionId, contextId, contactRevision:1, scope:'ordinary' };
  const email = 'organizer@preview.example.invalid';
  const encode = value => btoa(JSON.stringify(value)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const signed = encode({alg:'HS256',typ:'JWT'}) + '.' + encode({
    iss:'https://gomeet.su/auth/v1', aud:'authenticated', role:'authenticated', sub:actorId, session_id:sessionId,
    iat:now, exp:now + 86400, is_anonymous:false, email,
  });
  const accessToken = signed + '.ZGVtby1zZXNzaW9uLWludmFsaWQtZm9yLXdvcmtpbmctYXBp';
  const user = { id:actorId, email, email_confirmed_at:at, confirmed_at:at, aud:'authenticated', role:'authenticated',
    is_anonymous:false, app_metadata:{provider:'email',providers:['email']}, user_metadata:{}, created_at:at, updated_at:at };
  const session = {access_token:accessToken, refresh_token:'local-preview-fixture', token_type:'bearer', expires_in:86400,
    expires_at:now + 86400, user, _gomeetEmailResponse:true};
  const profile = { id:actorId, name:'Студия «Полночь»', username:'preview_studio', city:'Новосибирск', avatar_url:null,
    interests:[], setup_completed:true };
  const authHeaders = {'x-gomeet-auth-scope':'ordinary','x-gomeet-auth-context':contextId,'x-gomeet-auth-contact-revision':'1'};
  const offset = delta => new Date(now * 1000 + delta).toISOString();
  const events = [
    { eventId:eventIds.main, title:'Северное сияние', startsAt:offset(-60 * 60_000), endsAt:offset(5 * 60 * 60_000), active:true },
    { eventId:eventIds.prior, title:'Ночной сеанс', startsAt:offset(-8 * day), endsAt:offset(-8 * day + 3 * 60 * 60_000), active:false },
    { eventId:eventIds.empty, title:'Между строк', startsAt:offset(15 * day), endsAt:offset(15 * day + 3 * 60 * 60_000), active:true },
  ];
  const tickets = new Map([
    [ticketCodes.direct, { title:'Входной билет · GoMeet', unitId:randomUUID() }],
    [ticketCodes.refunded, { title:'Билет с возвратом', unitId:randomUUID(), refunded:true }],
    [ticketCodes.external, { title:'Билет другой площадки', providerId }],
    [ticketCodes.pending, { title:'Билет другой площадки · отметка на сверке', providerId, delayed:true }],
  ]);
  const entries = [];
  function seedJournal(eventId, count, end) {
    for (let i=0, left=count; left>0; i++) {
      const qty = Math.min(left, [1,2,1,3,1,1,2][i%7]);
      entries.push({operationId:randomUUID(), eventId, scannerId:actorId, source:'online',
        at:offset(end-(i+1)*30000), qty, outcome:'admitted'});
      left -= qty;
    }
  }
  seedJournal(eventIds.main, 178, 0);
  seedJournal(eventIds.prior, 184, -8*day+2*3600000);
  const admitted = id => entries.reduce((n,r) => n + (scope(id,r) && r.source==='online' ? r.qty : 0), 0);
  const receipts = new Map();
  const pendingEntries = new Map();
  let loginOperation;
  const send = (body, status = 200, headers = {}) => ({body, status, headers});

  const today = midnight(now*1000);
  const ledger = [];
  for (const [eventId, daysAgo, daily] of sales) {
    daily.forEach((tickets, i) => {
      const date = today - (daily.length-1-i+daysAgo)*day;
      const duration = Math.min(day,now*1000-date);
      const buyers = Math.ceil(tickets*.74);
      for (let j=0; j<buyers; j++) {
        const qty = j<tickets-buyers ? 2 : 1;
        ledger.push({eventId, time:date+Math.floor(duration*(j+.5)/buyers),
          activePaidBuyers:1,activePaidTickets:qty,netTicketMinor:qty*(i%3===0?180000:150000),
          confirmedRefunds:j===0 && tickets>=9 ? 1 : 0});
      }
    });
  }
  function metricRows({p_event_id:id,p_from:from,p_to:to}) {
    return ledger.filter(row => scope(id,row) && (!from || row.time>=Date.parse(from)) && (!to || row.time<Date.parse(to)));
  }

  function summary(body) {
    const rows = metricRows(body);
    const net = sum(rows, 'netTicketMinor');
    const sold = sum(rows, 'activePaidTickets');
    const buyers = sum(rows, 'activePaidBuyers');
    const refunds = sum(rows, 'confirmedRefunds');
    const refundMinor = String(Number(refunds) * 150000);
    // Attribute check-ins to the earliest tickets sold for that event.
    const remaining = new Map(events.map(({eventId}) => [eventId, admitted(eventId)]));
    const selected = new Set(rows);
    let admissions = 0;
    for (const row of ledger) {
      const n = Math.min(row.activePaidTickets,remaining.get(row.eventId));
      if (selected.has(row)) admissions += n;
      remaining.set(row.eventId,remaining.get(row.eventId)-n);
    }
    const returning = Math.round(Number(buyers)*.32);
    return {
      version:'rusu.metrics.v1', eventId:body.p_event_id, identity,
      period:{from:body.p_from,to:body.p_to,timeZone:body.p_timezone}, asOf:body.p_to ?? at,
      selected:{ paid:{orders:String(Number(buyers) + Number(refunds)), activeOrders:buyers,
        grossTickets:String(Number(sold) + Number(refunds)), refundedTickets:refunds, activeTickets:sold,
        grossTicketMinor:String(Number(net) + Number(refundMinor)), refundedTicketMinor:refundMinor, netTicketMinor:net,
        confirmedAdmissionQty:String(admissions),preservedAttendanceBasisQty:sold}, free:emptySales, legacy:emptySales },
      confirmedRefunds:{count:refunds,tickets:refunds,ticketMinor:refundMinor,feeMinor:String(Number(refunds) * 10000)},
      paidBuyers:{ active:buyers, new:String(Number(buyers)-returning), returning:String(returning) },
      lifetime:{netTicketMinor:sum(ledger,'netTicketMinor'),activePaidOrders:sum(ledger,'activePaidBuyers')},
      attendancePolicy:'preserved_history_basis_pending_ui_decision',
    };
  }

  function details(body) {
    const { p_from:from, p_to:to } = body;
    const rows = metricRows(body);
    const start = Date.parse(from ?? offset(-29 * day));
    const end = Date.parse(to ?? at);
    const groups = new Map();
    const eventTime = id => Date.parse(events.find(e=>e.eventId===id)?.startsAt);
    for (const row of rows) {
      let time = midnight(row.time);
      if (body.p_grain==='hour') time = Math.floor(row.time/3600000)*3600000;
      if (body.p_grain==='month') {
        const d = new Date(time + moscow);
        time = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)-moscow;
      }
      if (!groups.has(time)) groups.set(time,[]);
      groups.get(time).push(row);
    }
    const points = [...groups.keys()].sort((a,b)=>a-b).map(time => ({
      at:new Date(time).toISOString(),
      relativeDay:body.p_axis==='before' ? (midnight(time)-midnight(eventTime(body.p_event_id)))/day : null,
      ...totals(groups.get(time)),
    }));
    function windowTotals(from,to,id) {
      const {netTicketMinor,activePaidTickets,activePaidBuyers} = totals(metricRows({p_event_id:id,p_from:from,p_to:to}));
      return {from,to,netTicketMinor,activePaidTickets,activePaidBuyers,activePaidOrders:activePaidBuyers};
    }
    const current = windowTotals(from,to,body.p_event_id);
    const previousEnd = body.p_compare_event_id ? end-eventTime(body.p_event_id)+eventTime(body.p_compare_event_id) : start;
    const previous = windowTotals(new Date(previousEnd-(end-start)).toISOString(), new Date(previousEnd).toISOString(),
      body.p_compare_event_id ?? body.p_event_id);
    return {version:'rusu.metrics.details/1', identity, eventId:body.p_event_id, previousEventId:body.p_compare_event_id,
      period:{from,to,timeZone:'Europe/Moscow'}, asOf:to ?? at,grain:body.p_grain,axis:body.p_axis,comparisonMode:body.p_comparison,
      series:points.length ? {status:'ready',points} : {status:'empty_window',points:[]},
      comparison:from ? {status:'ready',windows:{current,previous}} : {status:'whole_history',windows:null},
      capacity:{paid:body.p_event_id ? {kind:'limited',value:'320'} : {kind:'unknown'}, free:{kind:'unknown'}},
      audience:{followersNow:'1842',savedNow:body.p_event_id ? '186' : '558'},
      refundStatuses:{requested:'0',under_review:rows.length ? '2' : '0',approved:'0',rejected:'0',bank_pending:'0',failed:'0',cancelled:'0'},
    };
  }

  function attendance(eventId) {
    const entered = admitted(eventId);
    const basis = Number(sum(metricRows({p_event_id:eventId}),'activePaidTickets'));
    return {version:'rusu.metrics.attendance.v2',basisVersion:'entered_plus_qualified_operational_remaining_per_order/1',
      sourceVersion:'r7.units_canonical_admission_refund/1',scope:'all_time',identity,eventId,asOf:at,
      ended:eventId === eventIds.prior,coverage:'complete',unknownOrders:'0',
      paid:{status:'known',currentActive:String(basis),confirmedEntered:String(entered),remainingAdmissions:String(basis - entered),chosenBasis:String(basis)},
      free:{status:'known',currentActive:'0',confirmedEntered:'0',remainingAdmissions:'0',chosenBasis:'0'},
    };
  }

  function promotions(query) {
    const expand = value => new Date(value).toISOString().replace('Z','000Z');
    const {from,to} = query.period ?? {};
    const asOf = expand(Math.max(Date.now(), Date.parse(to) + 1000 || 0));
    const eventIdsInScope = query.scope?.eventIds ?? Object.values(eventIds);
    const uses = metricRows({p_event_id:eventIds.main}).slice(-6)
      .filter(r=>(!from || r.time>=Date.parse(from)) && (!to || r.time<Date.parse(to)));
    const amount = Number(sum(uses,'netTicketMinor'));
    return { ...query, asOf, snapshot:{kind:'single_statement',asOf},eventIds:eventIdsInScope,
      basis:{periodUsage:'recognized_live_confirmed_application_gross',lifetimeCapacity:'all_confirmed_applications_and_current_reservations',group:'unavailable_source_has_no_group'},
      usageObservation:{status:'observed',observedFrom:from ? expand(from) : null,observedTo:to ? expand(to) : asOf,collectionCoverage:'not_asserted'},
      promos:eventIdsInScope.includes(eventIds.main) ? [{id:'22222222-2222-4222-8222-222222222222',eventId:eventIds.main,ticketId:null,
        code:'NIGHT125',discount:{kind:'fixed',value:'12500',unit:'minor_RUB'},feePayer:'buyer',active:true,validFrom:null,validUntil:null,
        version:'1',group:null,createdAt:expand(offset(-10 * day)),updatedAt:expand(offset(-day)),
        lifetime:{usageLimit:'30',confirmedApplicationLimitUsed:'6',activeReservations:'1',confirmedRemaining:'24',quoteRemaining:'23'},
        status:{enabled:true,window:'current',confirmedLimit:'available',quoteCapacity:'available'},
        periodUsage:{confirmedUses:String(uses.length),grossDiscountMinor:String(uses.length*12500),
          grossPurchaseMinor:String(amount+uses.length*12500),netPurchaseMinor:String(amount)},
      }] : [],
    };
  }

  function entry(query) {
    const event = events.find(item => item.eventId === query.eventId);
    const ticket = tickets.get(query.code);
    const response = extra => send({version:'entry/1',method:query.method,status:'ok',asOf:at,
      ...(query.eventId ? {eventId:query.eventId} : {}), ...extra});
    const rows = entries.filter(row => row.eventId === query.eventId);
    switch (query.method) {
      case 'assignedEvents': return response({ items:events.map(item => ({...item,role:'owner',canManageTeam:true})) });
      case 'invitations': return response({items:[],next:null});
      case 'externalPending': return response({items:[...pendingEntries.values()]
        .map(row => row.pendingOperation).filter(item => item.eventId === query.eventId),next:null});
      case 'journal': {
        const start = query.after ? rows.findIndex(row=>row.operationId===query.after)+1 : 0;
        const items = rows.slice(start,start+(query.limit ?? 50));
        return response({items,next:start+items.length<rows.length ? items.at(-1).operationId : null,
          externalQty:rows.filter(row => row.source === 'external').length});
      }
      case 'reconcile': {
        const pending = pendingEntries.get(query.operationId);
        const settled = receipts.get(query.operationId);
        if (pending) return response(pending);
        if (settled) return response({...settled,status:'settled'});
        return response({status:'missing'});
      }
      case 'preview': case 'commit': {
        const commit = query.method === 'commit';
        const prior = receipts.get(query.operationId);
        if (commit && prior) return response(prior);
        if (commit && pendingEntries.has(query.operationId)) return response(pendingEntries.get(query.operationId));
        if (!event?.active) return response({status:'event_unavailable'});
        if (!ticket || event.eventId !== eventIds.main) return response({status:'not_found'});
        const ticketPolicy = ticket.unitId ? {policy:'unit/1',unitId:ticket.unitId} : {policy:'external/1'};
        if (ticket.refunded) return response({status:'invalid_status',...ticketPolicy});
        const ticketState = {ticket:ticket.title,usedQty:ticket.admitted ? 1 : 0,remainingQty:ticket.admitted ? 0 : 1,totalQty:1};
        if (ticket.pending && !commit) return response({status:'provider_unavailable',...ticketState,...ticketPolicy});
        if (!commit || ticket.admitted) return response({status:ticket.admitted ? 'already' : 'ready',...ticketState,...ticketPolicy});
        if (query.qty !== 1 || typeof query.operationId !== 'string') return response({status:'too_many',...ticketState,...ticketPolicy});
        const checkedAt = new Date().toISOString();
        if (ticket.delayed) {
          ticket.pending = true;
          const result = {...ticketPolicy,status:'pending_external',pendingOperation:{operationId:query.operationId,eventId:query.eventId,at:checkedAt}};
          pendingEntries.set(query.operationId,result);
          return response(result);
        }
        ticket.admitted = true;
        entries.unshift({operationId:query.operationId,eventId:query.eventId,scannerId:actorId,source:ticket.unitId ? 'online' : 'external',
          ...(ticket.providerId ? {providerId:ticket.providerId} : {}),at:checkedAt,qty:1,outcome:'admitted'});
        const result = {...ticketPolicy,receipt:{operationId:query.operationId,actorId,method:'commit',outcome:'admitted',
          eventId:query.eventId,at:checkedAt,qty:1,usedQty:1,remainingQty:0,totalQty:1,deviceId:query.deviceId,
          ...(ticket.unitId ? {unitId:ticket.unitId} : {})}};
        receipts.set(query.operationId, result);
        return response(result);
      }
      default: return send({code:'PREVIEW_UNKNOWN_ENTRY_METHOD'},404);
    }
  }

  function respond(url, method, body, rawHeaders) {
    const route = url.pathname;
    const rpc = route.split('/rpc/')[1];
    const query = body?.p_request;
    if (route === '/auth/v1/user' && method === 'GET') return send(user,200,authHeaders);
    if (route === '/auth/v1/token' && method === 'POST') {
      loginOperation = rawHeaders['x-gomeet-auth-operation'];
      return send(session,200,loginOperation ? { ...authHeaders, 'x-gomeet-auth-operation':loginOperation } : authHeaders);
    }
    if (loginOperation && route === '/auth/v1/operations/' + loginOperation && method === 'GET') {
      return send({ok:true,operation:{operation_id:loginOperation,phase:'login',flow_id:null,issue_revision:null,
        context_id:null,contact_revision:null,scope:null,effect:'acknowledged',acknowledged_action:'login',
        application_finalized:true,native_lifetime:'terminated',send_capacity_held:0,dispatch_closed:true,
        continuation:'none',superseded:false}},200,{'x-gomeet-auth-operation':loginOperation});
    }
    if (route === '/rest/v1/events' && method === 'GET') {
      const eventFilter = url.searchParams.get('id');
      const publicEvents = events.filter(event => !eventFilter || eventFilter === 'eq.' + event.eventId
          || (eventFilter.startsWith('in.(') && eventFilter.slice(4,-1).split(',').includes(event.eventId)))
        .map(event => ({id:event.eventId,title:event.title,created_by:actorId,status:'published',starts_at:event.startsAt,ends_at:event.endsAt,cover_url:null}));
      return send(rawHeaders.accept?.includes('object+json') ? publicEvents[0] ?? null : publicEvents);
    }
    if (route === '/rest/v1/entry-offline-key' || rpc === 'event_offline_v2') return send({code:'offline_fixture_unavailable'},503);
    if (method === 'HEAD') return send(null,200,{'content-range':'*/0'});
    if (method === 'GET' && /^\/(?:rest\/v1|api\/target)\//.test(route)) return send([]);
    switch (rpc) {
      case 'my_account_setup_profile': case 'my_profile_for_mode': return send([profile]);
      case 'organizer_onboarding_v3': {
        const recovery = {generation:1,unsettled:[]};
        const results = {identity:{identity,recovery,availability:{profile:true,verification:'NOT_CONFIGURED',documents:'NOT_CONFIGURED',emailAcceptance:'NOT_CONFIGURED'}},
          recovery:{recovery},list:{profiles:[],next:null},acceptance_receipt:{acceptanceReceipt:null}};
        return send({version:'3.0.0',correlationId:query.correlationId,method:query.method,ok:true,effect:'none',error:null,result:results[query.method]});
      }
      case 'legal_action_v1': return send({contract:'legal-account/1',actorId,releaseId:contextId,uaVersion:'UA-fixture-1',accepted:true});
      case 'organizer_onboarding_own_status_v1': return send({contract:'organizer-own-status/1',actorId,identity,partyId,
        applicationStage:'collecting',restriction:'none',reason:null,nextAction:'open_cabinet',commercialAdmission:false,
        ownerManualAdmission:true,admissionSource:'owner_manual',asOf:at});
      case 'organizer_onboarding_flow_v1': return send({contract:'organizer-onboarding-flow/1',actorId,flow:'single-review/1',enabled:true});
      case 'launch_draft_access_v1': return send({contract:'launch-draft-access/1',actorId,createPolicy:'full-verification/1',createPrivateDraft:true});
      case 'organizer_access_v1': return send({version:'organizer-access/1',actorId,limitedCabinet:true,commercialAdmission:false,testAdmission:false,registrationAvailable:true});
      case 'organizer_metric_summary_r7_v1': return send(summary(body));
      case 'organizer_metric_details_v1': return send(details(body));
      case 'organizer_metric_attendance_v2': return send(attendance(body.p_event_id));
      case 'organizer_outbound_metrics_v1': {
        const empty = !metricRows(body).length || (body.p_event_id && body.p_event_id!==eventIds.main);
        const external = entries.filter(row => row.source === 'external').length;
        return send({version:'organizer-outbound-metrics/1',csvAdmissions:'0',providerAdmissions:empty ? '0' : String(external),
          channels:empty ? [] : [{providerId,label:'Билетная площадка',soldTickets:'18',grossAmountMinor:'2700000',refundedTickets:'2',
            refundAmountMinor:'300000',admissions:String(external),unissuedRefunds:'0',unissuedRefundAmountMinor:'0'}]});
      }
      case 'organizer_metric_promos_v1': return send(promotions(query));
      case 'event_entry_v1': case 'event_entry_unified_v1': return sendEntry(query);
      case 'event_offline_journal_v2': return send({version:'entry-offline-journal/2',eventId:body.p_event_id ?? query?.eventId ?? eventIds.main,
        canonicalQty:admitted(body.p_event_id ?? query?.eventId ?? eventIds.main),items:[]});
      case 'get_test_organizer_access': return send({allowed:false,testOnly:true,expiresAt:null});
      case 'privacy_disclosure_revision_v1': return send('fixture-revision');
      case 'my_legacy_achievement_awards_v1': case 'my_order_service_notices': return send([]);
      case 'organizer_registration_v1': case 'reward_program_status': case 'payout_capabilities': case 'organizer_summary_config_v1':
      case 'organizer_promotion_catalog_v1': case 'organizer_promotion_report_v1': case 'mark_notifications_read': return send(null);
      default: return send({code:'PREVIEW_UNBOUND',message:'API is unavailable in this local preview'},503);
    }
  }

  const sendEntry = query => query ? entry(query) : send({code:'PREVIEW_ENTRY_REQUEST_MISSING'},400);
  function resetEntry() {
    entries.splice(0,receipts.size);
    receipts.clear();
    pendingEntries.clear();
    for (const ticket of tickets.values()) {
      ticket.admitted = false;
      ticket.pending = false;
    }
  }

  return {session,respond,resetEntry};
}

export { eventIds, ticketCodes };
