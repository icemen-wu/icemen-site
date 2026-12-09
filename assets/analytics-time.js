(() => {
  'use strict';
  const zones={'Asia/Shanghai':'中国时间','Europe/Berlin':'德国时间'};
  function format(value,zone='Asia/Shanghai'){
    if(!value)return '尚未同步';
    if(typeof value==='string'&&!/(?:Z|[+-]\d{2}:?\d{2})$/.test(value))return value;
    const date=new Date(value);if(!Number.isFinite(date.getTime()))return String(value);
    return new Intl.DateTimeFormat('zh-CN',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(date);
  }
  window.IcemenAnalyticsTime={zones,format};
})();
