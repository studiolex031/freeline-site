/* ParkeringsVakt core — ren logik, körbar i browser + Node */
(function (root) {
  'use strict';
  var STRIPE_LINK = 'https://buy.stripe.com/eVq4gy6bS4Ez3YNeKQg7e0O';
  var MIN = 60000;

  function pad(n){ return String(n).padStart(2,'0'); }
  function clampMinutes(m){ m = Math.round(Number(m)||0); return Math.max(1, Math.min(24*60, m)); }

  /* Sluttid från varaktighet i minuter */
  function endFromDuration(startMs, minutes){
    return startMs + clampMinutes(minutes) * MIN;
  }

  /* Sluttid från klockslag "HH:MM" — passerat klockslag => imorgon (över midnatt) */
  function endFromClock(startMs, clock){
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(clock||'').trim());
    if(!m) return null;
    var h = +m[1], mi = +m[2];
    if(h>23 || mi>59) return null;
    var d = new Date(startMs);
    d.setHours(h, mi, 0, 0);
    if(d.getTime() <= startMs) d.setDate(d.getDate()+1);
    return d.getTime();
  }

  function remainingMs(endMs, nowMs){ return endMs - nowMs; }
  function elapsedMs(startMs, nowMs){ return Math.max(0, nowMs - startMs); }

  /* Färgstatus: grön >15, gul 5–15, röd <5 eller utgången */
  function statusFor(remaining){
    if(remaining <= 0) return 'expired';
    if(remaining < 5*MIN) return 'red';
    if(remaining <= 15*MIN) return 'yellow';
    return 'green';
  }
  function statusLabel(status){
    return {green:'Lugnt — gott om tid', yellow:'Dags att röra på sig snart',
      red:'Skynda dig tillbaka!', expired:'Parkeringstiden har gått ut'}[status] || '';
  }

  /* Varningstider (ms) för en parkering, enligt inställningar */
  function warningTimes(endMs, settings){
    settings = settings || {};
    var out = [];
    if(settings.warn15 !== false) out.push({key:'warn15', at:endMs-15*MIN, label:'15 minuter kvar'});
    if(settings.warn5 !== false)  out.push({key:'warn5',  at:endMs-5*MIN,  label:'5 minuter kvar'});
    if(settings.warnEnd !== false) out.push({key:'warnEnd', at:endMs, label:'Parkeringstiden har gått ut'});
    return out;
  }
  /* Vilka varningar ska visas nu (passerade, ej redan visade) */
  function dueWarnings(endMs, nowMs, settings, alreadyShown){
    alreadyShown = alreadyShown || [];
    return warningTimes(endMs, settings).filter(function(w){
      return nowMs >= w.at && alreadyShown.indexOf(w.key) === -1;
    });
  }

  function extendEnd(endMs, minutes){ return endMs + clampMinutes(minutes)*MIN; }

  /* Nedräkning: h:mm:ss om >=1h annars mm:ss; negativ => -mm:ss */
  function formatCountdown(ms){
    var neg = ms < 0;
    var s = Math.floor(Math.abs(ms)/1000);
    var h = Math.floor(s/3600), m = Math.floor((s%3600)/60), sec = s%60;
    var body = h>0 ? h+':'+pad(m)+':'+pad(sec) : pad(m)+':'+pad(sec);
    return (neg?'-':'')+body;
  }
  function formatClock(ms){
    var d = new Date(ms); return pad(d.getHours())+':'+pad(d.getMinutes());
  }
  function formatDuration(ms){
    var mins = Math.round(Math.abs(ms)/MIN);
    if(mins < 60) return mins+' min';
    var h = Math.floor(mins/60), m = mins%60;
    return m ? h+' h '+m+' min' : h+' h';
  }
  function formatDateTime(ms){
    var d = new Date(ms);
    return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+' '+formatClock(ms);
  }

  /* Avsluta parkering -> historikpost */
  function finishParking(active, nowMs){
    var onTime = nowMs <= active.endMs;
    return {
      id: active.id, place: active.place||'', reg: active.reg||'',
      startMs: active.startMs, endMs: active.endMs, finishedMs: nowMs,
      durationMs: Math.max(0, nowMs-active.startMs),
      onTime: onTime, late: !onTime,
      photos: active.photos||[], gps: active.gps||null, note: active.note||''
    };
  }

  function historyStats(history){
    history = history||[];
    var avoided = 0, totalMs = 0, late = 0;
    history.forEach(function(h){
      if(h.onTime) avoided++; else late++;
      totalMs += h.durationMs||0;
    });
    return { count: history.length, avoided: avoided, late: late,
             totalMs: totalMs, totalLabel: formatDuration(totalMs) };
  }

  /* Kalkyl: bot vs abonnemang */
  function fineVsSubscription(fineKr, monthlyKr){
    monthlyKr = monthlyKr||29;
    var months = fineKr/monthlyKr;
    return { fineKr:fineKr, monthlyKr:monthlyKr, months:months,
             years:months/12, label:'En bot på '+fineKr+' kr = '+months.toFixed(1).replace('.',',')+
               ' månaders abonnemang ('+(months/12).toFixed(1).replace('.',',')+' år)' };
  }

  /* .ics-export */
  function icsEscape(s){ return String(s||'').replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\n/g,'\\n'); }
  function icsDate(ms){
    var d=new Date(ms);
    return d.getUTCFullYear()+pad(d.getUTCMonth()+1)+pad(d.getUTCDate())+'T'+
      pad(d.getUTCHours())+pad(d.getUTCMinutes())+pad(d.getUTCSeconds())+'Z';
  }
  function buildIcs(active){
    return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//ParkeringsVakt//SV','BEGIN:VEVENT',
      'UID:'+active.id+'@parkeringsvakt','DTSTAMP:'+icsDate(Date.now()),
      'DTSTART:'+icsDate(active.startMs),'DTEND:'+icsDate(active.endMs),
      'SUMMARY:'+icsEscape('Parkering går ut '+formatClock(active.endMs)+(active.place?' — '+active.place:'')),
      'DESCRIPTION:'+icsEscape('ParkeringsVakt: flytta bilen före '+formatClock(active.endMs)+'.'),
      'BEGIN:VALARM','TRIGGER:-PT15M','ACTION:DISPLAY','DESCRIPTION:15 minuter kvar av parkeringen','END:VALARM',
      'BEGIN:VALARM','TRIGGER:-PT5M','ACTION:DISPLAY','DESCRIPTION:5 minuter kvar av parkeringen','END:VALARM',
      'END:VEVENT','END:VCALENDAR'].join('\r\n');
  }

  /* Demodata — tydligt märkt exempel. Aktiv: ca 42 min kvar. */
  function demoData(nowMs){
    nowMs = nowMs || Date.now();
    var active = {
      id:'demo-aktiv', demo:true,
      place:'Storgatan, p-skiva 2 h', reg:'ABC 123 (exempel)',
      startMs: nowMs - 78*MIN, endMs: nowMs + 42*MIN,
      photos:[], gps:null, note:'Exempeldata — så här ser det ut när vakten är igång.'
    };
    function past(daysAgo, startH, durMin, place, onTime){
      var s = new Date(nowMs); s.setDate(s.getDate()-daysAgo); s.setHours(startH,0,0,0);
      var start = s.getTime(), end = start + durMin*MIN;
      var fin = onTime ? end - 7*MIN : end + 18*MIN;
      return { id:'demo-hist-'+daysAgo+'-'+startH, demo:true, place:place,
        reg:'ABC 123 (exempel)', startMs:start, endMs:end, finishedMs:fin,
        durationMs: fin-start, onTime:onTime, late:!onTime, photos:[], gps:null, note:'' };
    }
    var history = [
      past(1, 10, 120, 'Storgatan, p-skiva 2 h', true),
      past(3, 14, 60,  'Centrumgaraget, plan 2, plats 14', true),
      past(6, 9,  180, 'Stationen, 3 h gratis', false)
    ];
    return { active:active, history:history,
             settings:{warn15:true, warn5:true, warnEnd:true}, reg:'ABC 123 (exempel)' };
  }

  var api = { STRIPE_LINK:STRIPE_LINK, clampMinutes:clampMinutes,
    endFromDuration:endFromDuration, endFromClock:endFromClock,
    remainingMs:remainingMs, elapsedMs:elapsedMs, statusFor:statusFor,
    statusLabel:statusLabel, warningTimes:warningTimes, dueWarnings:dueWarnings,
    extendEnd:extendEnd, formatCountdown:formatCountdown, formatClock:formatClock,
    formatDuration:formatDuration, formatDateTime:formatDateTime,
    finishParking:finishParking, historyStats:historyStats,
    fineVsSubscription:fineVsSubscription, buildIcs:buildIcs, demoData:demoData };

  if(typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ParkeringsVaktCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
