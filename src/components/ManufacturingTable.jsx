import React from 'react';

export function ManufacturingTable({ history, config, vocab }) {
  const formatTime = (seconds) => {
    if (seconds === null || seconds === undefined || seconds === Infinity) return '-';
    const t = Math.floor(seconds);
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = t % 60;
    if (h > 0) return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
    return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  };

  const getEventTypeLabel = (type) => {
    switch (type) {
      case 'INICIO': return 'INICIO';
      case 'LLEGADA': return 'LLEGADA';
      case 'FIN_ESCÁNER': return 'FIN ESC.';
      case 'FIN_EMPAQUE': return 'FIN EMP.';
      default: return type;
    }
  };

  const renderGraphic = (entry) => {
    const conveyorCount = entry.inputConveyorCount || 0;
    const bufferCount = entry.bufferCount || 0;
    const scannerBusy = entry.scannerBusy;
    const robotStates = entry.robotStates || [];

    const scannerSym = scannerBusy ? '(○)' : '[ ]';
    const conveyorStr = conveyorCount > 0 ? ' ' + '○ '.repeat(Math.min(conveyorCount, 6)).trim() : '';
    const bufferStr = bufferCount > 0 ? `[${bufferCount}]` : '[-]';

    const r1 = robotStates[0] === 'OCUPADO' ? '(🤖)' : '[  ]';
    const r2 = robotStates[1] === 'OCUPADO' ? '(🤖)' : '[  ]';

    return (
      <div style={{ fontFamily: 'monospace', fontSize: '11px', lineHeight: '1.4', whiteSpace: 'pre' }}>
        <div>Entrada: {scannerSym}{conveyorStr}</div>
        <div>Buffer:  {bufferStr}</div>
        <div>Robot1:  {r1}</div>
        <div>Robot2:  {r2}</div>
      </div>
    );
  };

  return (
    <div className="table-outer">
      <div className="table-wrapper">
        <table className="advanced-table">
          <thead>
            <tr>
              <th className="th-time">Hora</th>
              <th className="th-fel">Evento</th>
              <th className="th-server-group">Escáner</th>
              <th className="th-queue-group">Cinta Entrada</th>
              <th className="th-queue-group">Buffer</th>
              <th className="th-server-group">Robot 1</th>
              <th className="th-server-group">Robot 2</th>
              <th className="th-graphic">Esquema</th>
            </tr>
          </thead>
          <tbody>
            {history.map((entry, i) => {
              const scanner = entry.servers?.[0];
              const robot1 = entry.servers?.[1];
              const robot2 = entry.servers?.[2];

              return (
                <tr key={i} className={i % 2 === 0 ? 'row-even' : 'row-odd'}>
                  <td className="td-time">{formatTime(entry.time)}</td>
                  <td className={`td-fel ${entry.eventType !== 'INICIO' ? 'highlight-origin' : ''}`}>
                    {getEventTypeLabel(entry.eventType)}
                  </td>
                  <td className={`td-state ${scanner?.state === 'OCUPADO' ? 'td-server-busy' : 'td-server-idle'}`}>
                    {scanner?.state === 'OCUPADO' ? `P${scanner.clientId}` : 'LIBRE'}
                  </td>
                  <td className="td-queue" style={{ fontWeight: 'bold' }}>
                    {entry.inputConveyorCount || 0}
                  </td>
                  <td className="td-queue" style={{ fontWeight: 'bold', backgroundColor: entry.bufferCount >= (config.bufferCapacity || 8) ? '#fed7d7' : undefined }}>
                    {entry.bufferCount || 0}/{config.bufferCapacity || 8}
                  </td>
                  <td className={`td-state ${robot1?.state === 'OCUPADO' ? 'td-server-busy' : 'td-server-idle'}`}>
                    {robot1?.state === 'OCUPADO' ? 'OCUPADO' : 'LIBRE'}
                  </td>
                  <td className={`td-state ${robot2?.state === 'OCUPADO' ? 'td-server-busy' : 'td-server-idle'}`}>
                    {robot2?.state === 'OCUPADO' ? 'OCUPADO' : 'LIBRE'}
                  </td>
                  <td className="td-graphic">
                    {renderGraphic(entry)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
