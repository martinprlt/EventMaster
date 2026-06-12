import { UniformGenerator, ConstantGenerator, ListGenerator } from '../utils/generators.js';

// ============================================================================
// MOTOR DE SIMULACIÓN - CASO DE MANUFACTURA FLEXIBLE
// Recuperatorio 12/06/2026
// ============================================================================

let partIdCounter = 0;
let eventIdCounter = 0;

function resetManufacturingCounters() {
  partIdCounter = 0;
  eventIdCounter = 0;
}

function createMfgEvent(time, type, data = {}) {
  const priorities = {
    'FIN_EMPAQUE': 1,
    'FIN_ESCÁNER': 2,
    'LLEGADA': 4
  };
  return {
    id: ++eventIdCounter,
    time,
    type,
    data,
    priority: priorities[type] || 99
  };
}

export class ManufacturingSimulator {
  constructor(config = {}) {
    this.config = {
      maxTime: 28800,
      startTime: 0,
      arrivalInterval: '180',
      serviceTime: '240 - 360',
      packagingTime: '720 - 1080',
      bufferCapacity: 8,
      safetyTimeout: 720,
      numRobots: 2,
      ...config
    };

    this.arrivalGen = this.#parseGenerator(this.config.arrivalInterval);
    this.scannerGen = this.#parseGenerator(this.config.serviceTime);
    this.packagingGen = this.#parseGenerator(this.config.packagingTime);

    this.clock = this.config.startTime;
    this.fel = [];

    this.inputConveyor = [];
    this.scanner = { busy: false, endTime: null, currentPart: null };
    this.buffer = [];
    this.robots = Array.from({ length: this.config.numRobots }, () => ({
      busy: false, endTime: null, currentParts: null
    }));

    this.stats = {
      totalArrivals: 0,
      ejectedBySafety: 0,
      lostByBufferFull: 0,
      boxesProduced: 0,
      partsScanned: 0,
      clientsServed: 0,
      clientsAbandoned: 0,
      abandonmentsFirstHour: 0,
      clientsServedUntilSecondBreak: 0,
      serviceCompletions: 0,
      workCycles: 0,
      restCycles: 0,
      abandonedTotem: 0,
      abandonedWaitingRoom: 0
    };

    this.history = [];
    this.finished = false;

    this.#initialize();
  }

  #parseGenerator(input) {
    const str = String(input);
    if (str.includes(';')) {
      const values = str.split(';').map(s => parseFloat(s.trim()));
      return new ListGenerator(values);
    }
    if (str.includes('-')) {
      const [min, max] = str.split('-').map(s => parseFloat(s.trim()));
      return new UniformGenerator(min, max);
    }
    const val = parseFloat(str);
    return new ConstantGenerator(val);
  }

  #initialize() {
    resetManufacturingCounters();

    const firstArrival = this.clock + this.arrivalGen.next();
    const maxTime = this.config.startTime + this.config.maxTime;
    if (firstArrival <= maxTime) {
      this.fel.push(createMfgEvent(firstArrival, 'LLEGADA'));
    }

    this.#recordHistory('INICIO', 'Sistema vacío, primera llegada programada');
  }

  #getNextEvent() {
    if (this.fel.length === 0) return null;
    return this.fel.reduce((min, e) =>
      e.time < min.time || (e.time === min.time && e.priority < min.priority) ? e : min
    );
  }

  step() {
    if (this.finished) return false;

    const event = this.#getNextEvent();
    if (!event) {
      this.#finalize();
      this.finished = true;
      return false;
    }

    const maxTime = this.config.startTime + this.config.maxTime;
    if (event.time > maxTime) {
      this.clock = maxTime;
      this.#finalize();
      this.finished = true;
      return false;
    }

    this.clock = event.time;
    this.fel = this.fel.filter(e => e.id !== event.id);

    switch (event.type) {
      case 'LLEGADA':
        this.#handleArrival();
        break;
      case 'FIN_ESCÁNER':
        this.#handleScannerEnd(event);
        break;
      case 'FIN_EMPAQUE':
        this.#handlePackagingEnd(event);
        break;
    }

    this.#checkSafety();
    this.#checkAndStartPackaging();
    this.#recordHistory(event.type, this.#getEventDescription(event));

    return true;
  }

  #handleArrival() {
    const part = { id: ++partIdCounter, arrivalTime: this.clock };
    this.inputConveyor.push(part);
    this.stats.totalArrivals++;

    const nextArrival = this.clock + this.arrivalGen.next();
    const maxTime = this.config.startTime + this.config.maxTime;
    if (nextArrival <= maxTime) {
      this.fel.push(createMfgEvent(nextArrival, 'LLEGADA'));
    }

    this.#tryStartScanning();
  }

  #tryStartScanning() {
    if (this.scanner.busy || this.inputConveyor.length === 0) return;

    const part = this.inputConveyor.shift();
    this.scanner.busy = true;
    this.scanner.currentPart = part;
    const duration = this.scannerGen.next();
    this.scanner.endTime = this.clock + duration;

    this.fel.push(createMfgEvent(this.scanner.endTime, 'FIN_ESCÁNER', { partId: part.id }));
  }

  #handleScannerEnd(event) {
    this.scanner.busy = false;
    this.scanner.endTime = null;
    const part = this.scanner.currentPart;
    this.scanner.currentPart = null;
    this.stats.partsScanned++;

    if (this.buffer.length < this.config.bufferCapacity) {
      this.buffer.push(part);
    } else {
      this.stats.lostByBufferFull++;
    }

    this.#tryStartScanning();
  }

  #checkSafety() {
    const timeout = this.config.safetyTimeout;
    for (let i = this.inputConveyor.length - 1; i >= 0; i--) {
      const part = this.inputConveyor[i];
      if (this.clock - part.arrivalTime > timeout) {
        this.inputConveyor.splice(i, 1);
        this.stats.ejectedBySafety++;
      }
    }
  }

  #checkAndStartPackaging() {
    for (let i = 0; i < this.robots.length; i++) {
      const robot = this.robots[i];
      if (!robot.busy && this.buffer.length >= 2) {
        const part1 = this.buffer.shift();
        const part2 = this.buffer.shift();
        robot.busy = true;
        robot.currentParts = [part1, part2];
        const duration = this.packagingGen.next();
        robot.endTime = this.clock + duration;

        this.fel.push(createMfgEvent(robot.endTime, 'FIN_EMPAQUE', { robotIndex: i }));
      }
    }
  }

  #handlePackagingEnd(event) {
    const robotIndex = event.data.robotIndex;
    const robot = this.robots[robotIndex];
    robot.busy = false;
    robot.endTime = null;
    robot.currentParts = null;

    this.stats.boxesProduced++;
    this.stats.clientsServed++;
  }

  #finalize() {
    this.stats.partsInBufferAtEnd = this.buffer.length;
  }

  #getEventDescription(event) {
    switch (event.type) {
      case 'LLEGADA':
        return `P${partIdCounter} llega a cinta de alimentación`;
      case 'FIN_ESCÁNER':
        return `Escáner termina P${event.data.partId} -> buffer`;
      case 'FIN_EMPAQUE': {
        const r = event.data.robotIndex + 1;
        return `Robot ${r} termina empaque -> caja`;
      }
      default:
        return event.type;
    }
  }

  #recordHistory(eventType, action) {
    this.history.push({
      step: this.history.length + 1,
      time: this.clock,
      eventType,
      servers: [
        {
          id: 1,
          state: this.scanner.busy ? 'OCUPADO' : 'LIBRE',
          clientId: this.scanner.currentPart?.id,
          present: true,
          queue: this.inputConveyor.map(p => ({ id: p.id, priority: 'A' }))
        },
        ...this.robots.map((r, i) => ({
          id: i + 2,
          state: r.busy ? 'OCUPADO' : 'LIBRE',
          clientId: r.currentParts?.[0]?.id,
          present: true,
          queue: []
        }))
      ],
      queueLength: this.inputConveyor.length,
      vipQueueLength: this.buffer.length,
      commonQueueLength: this.inputConveyor.length,
      queueClients: this.inputConveyor.map(p => ({ id: p.id, priority: 'A' })),
      fel: this.fel.map(e => ({ ...e })),
      szBusy: false,
      securityZoneClient: null,
      buffer: this.buffer.map(p => ({ id: p.id })),
      inputConveyorCount: this.inputConveyor.length,
      bufferCount: this.buffer.length,
      scannerBusy: this.scanner.busy,
      robotStates: this.robots.map(r => r.busy ? 'OCUPADO' : 'LIBRE'),
      action
    });
  }

  getCurrentState() {
    return {
      clock: this.clock,
      servers: [
        {
          id: 1,
          state: this.scanner.busy ? 'OCUPADO' : 'LIBRE',
          clientInService: this.scanner.currentPart ? { id: this.scanner.currentPart.id } : null,
          present: true,
          queue: this.inputConveyor.map(p => ({ id: p.id, priority: 'A' }))
        },
        ...this.robots.map((r, i) => ({
          id: i + 2,
          state: r.busy ? 'OCUPADO' : 'LIBRE',
          clientInService: r.currentParts ? { id: r.currentParts[0].id } : null,
          present: true,
          queue: []
        }))
      ],
      queues: {
        default: this.inputConveyor.map(p => ({ id: p.id, priority: 'A', arrivalTime: p.arrivalTime })),
        vip: this.buffer.map(p => ({ id: p.id, priority: 'A', arrivalTime: p.arrivalTime })),
        specialists: []
      },
      history: [...this.history],
      stats: { ...this.stats },
      checkpoints: [],
      isFinished: this.finished,
      manufacturingState: {
        inputConveyorCount: this.inputConveyor.length,
        bufferCount: this.buffer.length,
        scannerBusy: this.scanner.busy,
        robotStates: this.robots.map(r => r.busy ? 'OCUPADO' : 'LIBRE'),
        ejectedBySafety: this.stats.ejectedBySafety,
        lostByBufferFull: this.stats.lostByBufferFull,
        boxesProduced: this.stats.boxesProduced,
        partsInBufferAtEnd: this.buffer.length,
        partsScanned: this.stats.partsScanned
      }
    };
  }

  getResults() {
    if (!this.finished) {
      this.#finalize();
      this.finished = true;
    }

    const totalTime = this.config.maxTime;
    const scannerBusyTime = this.history.reduce((acc, h) => {
      if (h.scannerBusy) return acc + 1;
      return acc;
    }, 0);

    return {
      history: this.history,
      stats: {
        ...this.stats,
        totalTime,
        serverStats: [
          {
            id: 1,
            utilization: totalTime > 0 ? ((this.stats.partsScanned * ((4 + 6) / 2 * 60)) / totalTime * 100).toFixed(1) : 0,
            clientsServed: this.stats.partsScanned
          },
          ...this.robots.map((r, i) => ({
            id: i + 2,
            utilization: totalTime > 0 ? ((this.stats.boxesProduced * ((12 + 18) / 2 * 60)) / (totalTime / 2) * 100).toFixed(1) : 0,
            clientsServed: this.stats.boxesProduced
          }))
        ]
      }
    };
  }

  isFinished() {
    return this.finished;
  }

  addCheckpoint() {}
}
