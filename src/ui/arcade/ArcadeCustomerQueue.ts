import * as THREE from 'three';
import { DESPAWN_Z, LEAVE_TIMEOUT, QUEUE_SLOTS, ROOM } from './layout';
import { Customer, Product, type CustomerArchetypeId } from '../../sim/types';
import { PharmChrisEngine } from '../../sim/engine';
import { PharmacyShelves3D, normalizeCategory } from './PharmacyShelves3D';
import { ArcadeCustomer } from './ArcadeCustomer';
import { customerArtMode, SpriteBatch } from './kit/spriteBatch';
import { customerLook } from './kit/look';
import { CUSTOMERS_ROSTER } from '../../sim/customers';
import { CUSTOMER_ARCHETYPES, type StoreRun } from '../../sim/progression';

/** First four customers cast shadows; the tail of the queue does not. */
const CROWD_SHADOW_LIMIT = 4;

/** Fractions of the fuse the debug crowd is posed at, one per archetype. */
const DEBUG_PATIENCE = [0.62, 0.26, 0.08, 0.9] as const;

export interface CounterServiceResult {
  success: boolean;
  customer: Customer;
  productServed?: Product;
  cashEarned: number;
  outOfStockCategory?: string;
}

export interface ArcadeCustomerQueueOptions {
  engine: PharmChrisEngine;
  shelves: PharmacyShelves3D;
  maxQueue?: number;
  initialSpawn?: number;
  /** The economy owns the clock; when false the queue never spawns on its own. */
  autoSpawn?: boolean;
  /**
   * The economy's live queue. When present the crowd mirrors the real fuse from it
   * instead of running a parallel clock, so a bar can never drain at the wrong rate
   * or promise patience the sim has already spent.
   */
  run?: Pick<StoreRun, 'queue'>;
}

export class ArcadeCustomerQueue {
  public group: THREE.Group;
  public engine: PharmChrisEngine;
  public shelves: PharmacyShelves3D;
  public maxQueue: number;
  /**
   * The crowd as one atlas batch. Non-null only under `?art=sprites`; the 3D rig
   * path stays the default and is untouched.
   */
  public sprites: SpriteBatch | null = null;
  
  private customers: ArcadeCustomer[] = [];
  private shadowLodCount = -1;
  private spawnTimer: number = 0;
  private spawnInterval: number = 6.0;
  public autoSpawn: boolean = true;
  private readonly run: Pick<StoreRun, 'queue'> | null;
  /** Seconds since the queue was built; the sprite batch uses it to animate. */
  private elapsed: number = 0;

  constructor(options: ArcadeCustomerQueueOptions) {
    this.engine = options.engine;
    this.shelves = options.shelves;
    this.maxQueue = options.maxQueue ?? 5;
    this.autoSpawn = options.autoSpawn ?? true;
    this.run = options.run ?? null;
    this.group = new THREE.Group();

    const spriteMode = customerArtMode() === 'sprites';
    // The batch is always built: in rig mode it carries only the patience bars, the
    // next pointer and the serving ring, which are the same three quads either way
    // and cost one draw call on top of the rigs.
    this.sprites = new SpriteBatch(16, { overlaysOnly: !spriteMode });
    this.sprites.group.name = 'customer-sprite-layer';
    if (spriteMode) {
      // Rasterise the authored roster up front: a customer appearing with an
      // empty atlas cell would pop in a frame late.
      for (const data of CUSTOMERS_ROSTER) this.sprites.preload(customerLook(data));
    }
    this.group.add(this.sprites.group);

    // Spawn initial customers immediately on initialization (default 2)
    const initialSpawn = options.initialSpawn ?? 2;
    for (let i = 0; i < initialSpawn; i++) {
      this.spawnCustomer();
    }
  }

  public get queueLength(): number {
    return this.customers.filter((c) => c.state !== 'leaving').length;
  }

  public getFrontCustomer(): ArcadeCustomer | null {
    const active = this.customers.filter((c) => c.state !== 'leaving');
    return active.length > 0 ? active[0] : null;
  }

  public spawnCustomer(): ArcadeCustomer | null {
    if (this.queueLength >= this.maxQueue) {
      return null;
    }

    const custData = this.engine.getCurrentCustomer();
    const slotIndex = this.queueLength;
    const entry = this.queueEntry(custData.id);
    const customer = new ArcadeCustomer(custData, slotIndex, {
      archetype: entry?.archetype,
      patience: entry?.patience,
      patienceMax: entry?.patienceMax,
    });
    if (entry) customer.noteInRun();

    this.customers.push(customer);
    this.group.add(customer.mesh);
    return customer;
  }

  /** Spawns the mesh for a customer the economy has already decided on. */
  public spawnFrom(data: Customer, archetype?: CustomerArchetypeId | null): ArcadeCustomer | null {
    if (this.queueLength >= this.maxQueue) return null;
    const entry = this.queueEntry(data.id);
    const customer = new ArcadeCustomer(data, this.queueLength, {
      archetype: archetype ?? entry?.archetype,
      patience: entry?.patience,
      patienceMax: entry?.patienceMax,
    });
    if (entry) customer.noteInRun();
    this.customers.push(customer);
    this.group.add(customer.mesh);
    return customer;
  }

  /**
   * The economy's queue entry for an id, or null. Linear scan: the queue is at most
   * six long, and an id map per frame would allocate more than it saves.
   */
  private queueEntry(id: string): StoreRun['queue'][number] | null {
    if (!this.run) return null;
    const queue = this.run.queue;
    for (let i = 0; i < queue.length; i++) {
      if (queue[i].id === id) return queue[i];
    }
    return null;
  }

  public injectCustomer(data: Customer, state: 'walking' | 'queued' | 'serving' = 'serving'): ArcadeCustomer {
    const customer = new ArcadeCustomer(data, 0);
    customer.state = state;
    if (state === 'serving') {
      const front = QUEUE_SLOTS[0];
      customer.position.set(front.x, 0, ROOM.maxZ + 0.9);
      customer.targetPosition.set(front.x, 0, front.z);
    }
    this.customers.unshift(customer);
    this.group.add(customer.mesh);
    this.reindexSlots();
    return customer;
  }

  public getCustomerCategory(cust: ArcadeCustomer): { category: string; product: Product } {
    const matchedId = cust.data.matchedProductIds[0];
    const product = this.engine.getAllProducts().find((p) => p.id === matchedId) || this.engine.getAllProducts()[0];
    const cat = product.isColdChain ? 'cold_chain' : normalizeCategory(product.category);
    return { category: cat, product };
  }

  public processCounterService(playerAtCounter: boolean): CounterServiceResult | null {
    if (!playerAtCounter) return null;

    const front = this.getFrontCustomer();
    if (!front || front.state !== 'serving') return null;

    // Find matching product
    const { category: cat, product } = this.getCustomerCategory(front);

    // Check if shelf has stock
    if (this.shelves.getStock(cat) <= 0) {
      return {
        success: false,
        customer: front.data,
        cashEarned: 0,
        outOfStockCategory: cat,
      };
    }

    // Consume shelf stock and complete transaction
    this.shelves.consumeStock(cat, 1);
    const cash = Math.min(front.data.budget, product.baseRetail);

    front.setLeaving();
    this.reindexSlots();

    return {
      success: true,
      customer: front.data,
      productServed: product,
      cashEarned: cash,
    };
  }

  /**
   * Crowd LOD for the shadow pass only.
   *
   * The spec's budget assumes ten characters, and past the fourth the player is not
   * reading faces — he is reading a queue. Dropping castShadow on the tail of the
   * queue removes one draw per material per customer from the shadow pass without
   * touching the visible mesh, and every customer keeps its own contact shadow.
   */
  private refreshShadowLod(): void {
    const active = this.customers.filter((c) => c.state !== 'leaving');
    if (active.length === this.shadowLodCount) return;
    this.shadowLodCount = active.length;
    active.forEach((cust, idx) => {
      const cast = idx < CROWD_SHADOW_LIMIT;
      cust.mesh.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) mesh.castShadow = cast;
      });
    });
  }

  public reindexSlots(): void {
    const active = this.customers.filter((c) => c.state !== 'leaving');
    active.forEach((cust, idx) => {
      cust.updateTargetSlot(idx);
    });
  }

  /**
   * Place the sprite crowd for the current camera. Called after the follow camera
   * settles so a moving camera does not shear the quads by one frame.
   */
  public syncSprites(camera?: THREE.Camera): void {
    if (!this.sprites) return;
    this.sprites.sync(this.customers);
    if (camera) this.sprites.update(camera, this.elapsed);
  }

  /**
   * Mirror the economy's fuse onto the body. Returns true when a customer the sim
   * has already dropped is still standing here, so the caller can close the gap.
   */
  private syncPatience(): boolean {
    if (!this.run) return false;
    let lost = false;
    for (const cust of this.customers) {
      if (cust.state === 'leaving') continue;
      const entry = this.queueEntry(cust.data.id);
      if (entry) {
        cust.noteInRun();
        cust.setPatience(entry.patience, entry.patienceMax);
      } else if (cust.linkedToRun) {
        // The sim dropped them (patience, brand, price). Leave the way anyone
        // refused at the counter leaves — it is the walk-out the bar warned about.
        cust.setLeaving();
        lost = true;
      }
    }
    return lost;
  }

  public update(delta: number): void {
    this.refreshShadowLod();
    this.elapsed += delta;

    // Automatic spawner (legacy path; the arcade economy drives spawning instead)
    if (this.autoSpawn) {
      this.spawnTimer += delta;
      if (this.spawnTimer >= this.spawnInterval) {
        this.spawnTimer = 0;
        if (this.queueLength < this.maxQueue) {
          this.spawnCustomer();
        }
      }
    }

    if (this.syncPatience()) this.reindexSlots();

    // Update all customer movement & animations
    for (let i = this.customers.length - 1; i >= 0; i--) {
      const cust = this.customers[i];
      cust.update(delta);

      // Remove a customer once they are out the door. The previous test required
      // z >= ROOM.maxZ + 2.6 while the exit waypoint was ROOM.maxZ + 2.4, so no
      // customer ever qualified: 147 ghosts by day 5 cost 63% of the frame budget.
      // The timeout is the backstop for a customer that reaches its walk target
      // and stops there, which is exactly how the leak stayed invisible.
      const gone =
        cust.state === 'leaving' &&
        (cust.position.z >= DESPAWN_Z || cust.leavingFor >= LEAVE_TIMEOUT);
      if (gone) {
        this.group.remove(cust.mesh);
        this.customers.splice(i, 1);
      }
    }

    // Defensive cap: the scene must never accumulate more bodies than the queue
    // can hold, whatever a future state machine does.
    const cap = this.maxQueue * 3 + 6;
    if (this.customers.length > cap) {
      const excess = this.customers.length - cap;
      let removed = 0;
      for (let i = 0; i < this.customers.length && removed < excess; i++) {
        if (this.customers[i].state !== 'leaving') continue;
        this.group.remove(this.customers[i].mesh);
        this.customers.splice(i, 1);
        i--;
        removed++;
      }
    }
  }

  /**
   * Proof hook for `?debug=1`: replace the visible queue with one of each archetype,
   * posed at a different point on its fuse. The economy keeps running; these bodies
   * are not linked to it, so the fuse holds still for the screenshot.
   */
  public debugCrowd(
    archetypes: readonly CustomerArchetypeId[] = ['student', 'mama', 'runner', 'aunty'],
  ): ArcadeCustomer[] {
    for (const cust of this.customers) this.group.remove(cust.mesh);
    this.customers.length = 0;
    const stamp = Date.now().toString(36);
    const out: ArcadeCustomer[] = [];

    archetypes.forEach((archetype, idx) => {
      const template = CUSTOMERS_ROSTER[idx % CUSTOMERS_ROSTER.length];
      const patienceMax = CUSTOMER_ARCHETYPES[archetype].patienceSeconds;
      const fraction = DEBUG_PATIENCE[Math.min(idx, DEBUG_PATIENCE.length - 1)];
      const data: Customer = {
        ...template,
        id: `probe_${archetype}_${stamp}_${idx}`,
        name: CUSTOMER_ARCHETYPES[archetype].displayName,
        patienceMax,
      };
      const customer = new ArcadeCustomer(data, idx, {
        archetype,
        patience: patienceMax * fraction,
        patienceMax,
      });
      this.customers.push(customer);
      this.group.add(customer.mesh);
      out.push(customer);
    });

    this.reindexSlots();
    for (const customer of out) {
      // Stand them straight in their slots: the proof is of what a player reads in
      // a settled queue, not of four people walking in from the door.
      customer.position.set(customer.targetPosition.x, 0, customer.targetPosition.z);
      customer.update(0.0001);
    }
    return out;
  }
}
