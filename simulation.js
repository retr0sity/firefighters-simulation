const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

let running = false;
let animationId = null;
let lastStep = 0;

// Simulation state
let ticks = 0;
let trees = [];
let scouters = [];
let groundUnits = [];
let fireMarkers = [];
let totalTrees = 0;
let fireDetections = 0;
let waterUsed = 0;

const BASE_X = canvas.width / 2;
const BASE_Y = canvas.height / 2;

// Shows the value of a slider next to it
function showValue(slider) {
    const isPercent = slider.id === 'forest-density' || slider.id === 'fire-spread';
    document.getElementById('val-' + slider.id).textContent = slider.value + (isPercent ? '%' : '');
}

const sliders = [...document.querySelectorAll('input[type="range"]')];
sliders.forEach(slider => {
    showValue(slider);
    slider.addEventListener('input', () => {
        showValue(slider);
        // These four describe the start, so they need a new forest. The others count from the next step on
        if (['forest-density', 'initial-fires', 'num-scouters', 'num-ground'].includes(slider.id)) setup();
        scouters.forEach(readSettings);
        groundUnits.forEach(readSettings);
        draw();
    });
});

function readSettings(unit) {
    const value = id => parseInt(document.getElementById(id).value);
    if (unit instanceof Scouter) {
        unit.speed = value('scouter-speed');
        unit.detectionRadius = value('scouter-detection');
    } else {
        unit.speed = value('ground-speed');
        unit.waterCapacity = value('water-capacity');
        unit.currentWater = Math.min(unit.currentWater, unit.waterCapacity);
    }
}

function circle(x, y, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
}

class Tree {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.state = 0; // 0=healthy, 1=burning, 2=burning-long, 3=extinguished, 4=burned-out
        this.burnTime = 0;
        this.maxBurnTime = 80; // Will be set from slider
    }

    update() {
        // Get current burn duration from slider
        this.maxBurnTime = parseInt(document.getElementById('burn-duration').value);
        
        if (this.state === 1 || this.state === 2) {
            this.burnTime++;
            if (this.burnTime >= this.maxBurnTime / 2 && this.state === 1) {
                this.state = 2;
            }
            if (this.burnTime >= this.maxBurnTime) {
                this.state = 4;
            }
        }
    }

    draw() {
        const burning = this.state === 1 || this.state === 2;
        if (burning) circle(this.x, this.y, 9 + Math.random() * 4, 'rgba(255, 122, 26, .28)');
        circle(this.x, this.y, this.state === 4 ? 3 : burning ? 5.5 : 5, ['#4f9e58', '#ffb02e', '#ff5a1f', '#7cc7ee', '#070b08'][this.state]);
    }
}

class Scouter {
    constructor() {
        // Start scouters away from base
        let distFromBase = 0;
        do {
            this.x = Math.random() * canvas.width;
            this.y = Math.random() * canvas.height;
            distFromBase = Math.sqrt((this.x - BASE_X) ** 2 + (this.y - BASE_Y) ** 2);
        } while (distFromBase < 100); // Keep at least 100px from base
        
        this.speed = parseInt(document.getElementById('scouter-speed').value);
        this.detectionRadius = parseInt(document.getElementById('scouter-detection').value);
        this.angle = Math.random() * Math.PI * 2;
        this.targetFire = null;
        this.patrolling = true;
    }

    update() {
        // Detect fires within detection radius
        trees.forEach(tree => {
            if ((tree.state === 1 || tree.state === 2) && this.distance(tree) < this.detectionRadius) {
                // Check if fire marker already exists at this location
                let hasMarker = fireMarkers.some(m => 
                    Math.abs(m.x - tree.x) < 5 && Math.abs(m.y - tree.y) < 5
                );
                
                if (!hasMarker) {
                    // Create new fire marker
                    fireMarkers.push({ x: tree.x, y: tree.y, tree: tree, assigned: false });
                    fireDetections++;
                }
                
                // Set this fire as target for monitoring if we don't have one
                if (!this.targetFire) {
                    this.targetFire = tree;
                    this.patrolling = false;
                }
            }
        });

        // Movement behavior
        if (this.patrolling) {
            // Random patrol movement
            this.angle += (Math.random() - 0.5) * 0.3;
            this.x += Math.cos(this.angle) * this.speed;
            this.y += Math.sin(this.angle) * this.speed;

            // Bounce off edges
            if (this.x < 20 || this.x > canvas.width - 20) this.angle = Math.PI - this.angle;
            if (this.y < 20 || this.y > canvas.height - 20) this.angle = -this.angle;
        } else if (this.targetFire) {
            // Monitor the fire (but don't extinguish it!)
            if (this.targetFire.state === 1 || this.targetFire.state === 2) {
                // Stay near the fire to monitor it
                const dx = this.targetFire.x - this.x;
                const dy = this.targetFire.y - this.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                
                // Maintain distance of ~50 pixels from fire
                if (dist > 60) {
                    this.x += (dx / dist) * this.speed;
                    this.y += (dy / dist) * this.speed;
                } else if (dist < 40) {
                    this.x -= (dx / dist) * this.speed;
                    this.y -= (dy / dist) * this.speed;
                }
            } else {
                // Fire is extinguished or burned out, resume patrol
                this.targetFire = null;
                this.patrolling = true;
            }
        }
    }

    distance(tree) {
        const dx = tree.x - this.x;
        const dy = tree.y - this.y;
        return Math.sqrt(dx * dx + dy * dy);
    }

    draw() {
        // What it can see, while it is still looking
        if (this.patrolling) circle(this.x, this.y, this.detectionRadius, 'rgba(255, 255, 255, .06)');

        // A helicopter from above: two blades and the cabin
        const turn = running ? ticks * 0.5 : 0.6;
        ctx.strokeStyle = 'rgba(255, 255, 255, .8)';
        ctx.lineWidth = 2;
        for (const angle of [turn, turn + Math.PI / 2]) {
            ctx.beginPath();
            ctx.moveTo(this.x - Math.cos(angle) * 11, this.y - Math.sin(angle) * 11);
            ctx.lineTo(this.x + Math.cos(angle) * 11, this.y + Math.sin(angle) * 11);
            ctx.stroke();
        }
        circle(this.x, this.y, 4.5, '#fff');
    }
}

class GroundUnit {
    constructor() {
        this.x = BASE_X;
        this.y = BASE_Y;
        this.speed = parseInt(document.getElementById('ground-speed').value);
        this.waterCapacity = parseInt(document.getElementById('water-capacity').value);
        this.currentWater = this.waterCapacity;
        this.targetFire = null;
        this.returningToBase = false;
        this.assignedToFire = false; // Track if assigned to a fire
    }

    update() {
        // Check if out of water
        if (this.currentWater <= 0 && !this.returningToBase) {
            this.returningToBase = true;
            this.targetFire = null;
            this.assignedToFire = false;
        }

        // Return to base logic
        if (this.returningToBase) {
            const dx = BASE_X - this.x;
            const dy = BASE_Y - this.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist < 10) {
                this.currentWater = this.waterCapacity;
                this.returningToBase = false;
                this.targetFire = null;
                this.assignedToFire = false;
            } else {
                this.moveWithCollision(dx / dist, dy / dist);
            }
            return;
        }

        // Validate current target - clear if no longer burning
        if (this.targetFire && this.targetFire.state !== 1 && this.targetFire.state !== 2) {
            this.targetFire = null;
            this.assignedToFire = false;
        }

        // Move to and extinguish fire if we have a target
        if (this.targetFire && this.assignedToFire) {
            // Double-check target is still burning
            if (this.targetFire.state === 1 || this.targetFire.state === 2) {
                const dx = this.targetFire.x - this.x;
                const dy = this.targetFire.y - this.y;
                const dist = Math.sqrt(dx * dx + dy * dy);

                if (dist < 15 && this.currentWater > 0) {
                    // Extinguish the fire
                    this.targetFire.state = 3;
                    this.currentWater--;
                    waterUsed++;
                    
                    // Remove the marker of this fire. Fires next to it keep theirs
                    fireMarkers = fireMarkers.filter(m => m.tree !== this.targetFire);
                    
                    // Release assignment
                    this.targetFire = null;
                    this.assignedToFire = false;
                } else if (dist > 0) {
                    // Move toward the fire with collision avoidance
                    this.moveWithCollision(dx / dist, dy / dist);
                }
            } else {
                // Target is no longer burning
                this.targetFire = null;
                this.assignedToFire = false;
            }
        } else if (!this.assignedToFire) {
            // No assignment - return toward base slowly
            const dx = BASE_X - this.x;
            const dy = BASE_Y - this.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist > 30) {
                this.moveWithCollision(dx / dist * 0.5, dy / dist * 0.5);
            }
        }
    }

    moveWithCollision(dirX, dirY) {
        const newX = this.x + dirX * this.speed;
        const newY = this.y + dirY * this.speed;
        
        // Check for tree collisions
        let blocked = false;
        for (let tree of trees) {
            if (tree.state === 0 || tree.state === 1 || tree.state === 2) { // Only avoid healthy and burning trees
                const dist = Math.sqrt((newX - tree.x) ** 2 + (newY - tree.y) ** 2);
                if (dist < 10) { // Collision distance
                    blocked = true;
                    break;
                }
            }
        }
        
        if (!blocked) {
            this.x = newX;
            this.y = newY;
        } else {
            // Try to go around - try perpendicular directions
            const altX1 = this.x + (-dirY) * this.speed;
            const altY1 = this.y + dirX * this.speed;
            
            let canGoAlt1 = true;
            for (let tree of trees) {
                if (tree.state === 0 || tree.state === 1 || tree.state === 2) {
                    const dist = Math.sqrt((altX1 - tree.x) ** 2 + (altY1 - tree.y) ** 2);
                    if (dist < 10) {
                        canGoAlt1 = false;
                        break;
                    }
                }
            }
            
            if (canGoAlt1) {
                this.x = altX1;
                this.y = altY1;
            } else {
                // Try other perpendicular direction
                const altX2 = this.x + dirY * this.speed;
                const altY2 = this.y + (-dirX) * this.speed;
                
                let canGoAlt2 = true;
                for (let tree of trees) {
                    if (tree.state === 0 || tree.state === 1 || tree.state === 2) {
                        const dist = Math.sqrt((altX2 - tree.x) ** 2 + (altY2 - tree.y) ** 2);
                        if (dist < 10) {
                            canGoAlt2 = false;
                            break;
                        }
                    }
                }
                
                if (canGoAlt2) {
                    this.x = altX2;
                    this.y = altY2;
                }
                // If both perpendicular directions blocked, just don't move this tick
            }
        }
    }

    distance(tree) {
        const dx = tree.x - this.x;
        const dy = tree.y - this.y;
        return Math.sqrt(dx * dx + dy * dy);
    }

    draw() {
        if (this.targetFire) {
            ctx.strokeStyle = 'rgba(255, 255, 255, .55)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(this.x, this.y);
            ctx.lineTo(this.targetFire.x, this.targetFire.y);
            ctx.stroke();
            ctx.setLineDash([]);
        }

        // The truck, and on its roof how much water is left
        ctx.fillStyle = '#fff';
        ctx.fillRect(this.x - 10, this.y - 7, 20, 14);
        ctx.fillStyle = '#e02616';
        ctx.fillRect(this.x - 8.5, this.y - 5.5, 17, 11);
        ctx.fillStyle = '#7cc7ee';
        ctx.fillRect(this.x - 6, this.y - 2, 12 * this.currentWater / this.waterCapacity, 4);
    }
}

function setup() {
    ticks = 0;
    trees = [];
    scouters = [];
    groundUnits = [];
    fireMarkers = [];
    totalTrees = 0;
    fireDetections = 0;
    waterUsed = 0;

    // Generate forest
    const density = parseInt(document.getElementById('forest-density').value);
    const gridSize = 20;
    for (let x = gridSize; x < canvas.width - gridSize; x += gridSize) {
        for (let y = gridSize; y < canvas.height - gridSize; y += gridSize) {
            const distFromBase = Math.sqrt((x - BASE_X) ** 2 + (y - BASE_Y) ** 2);
            if (Math.random() * 100 < density && distFromBase > 50) {
                trees.push(new Tree(x + Math.random() * 10 - 5, y + Math.random() * 10 - 5));
                totalTrees++;
            }
        }
    }

    // Create scouters
    const numScouters = parseInt(document.getElementById('num-scouters').value);
    for (let i = 0; i < numScouters; i++) {
        scouters.push(new Scouter());
    }

    // Create ground units
    const numGround = parseInt(document.getElementById('num-ground').value);
    for (let i = 0; i < numGround; i++) {
        const unit = new GroundUnit();
        // Spread them out slightly around the base so they're visible
        unit.x = BASE_X + (Math.random() - 0.5) * 30;
        unit.y = BASE_Y + (Math.random() - 0.5) * 30;
        groundUnits.push(unit);
    }

    // Start initial fires
    const initialFires = parseInt(document.getElementById('initial-fires').value);
    const healthyTrees = trees.filter(t => t.state === 0);
    const count = Math.min(initialFires, healthyTrees.length);
    for (let i = 0; i < count; i++) {
        // Take the tree out of the list, so that it is not picked twice
        const [randomTree] = healthyTrees.splice(Math.floor(Math.random() * healthyTrees.length), 1);
        randomTree.state = 1;
    }

    updateStats();
    draw();
}

// Sends the nearest free truck to every fire that is still waiting for one
function sendTrucks() {
    for (const marker of fireMarkers) {
        if (marker.assigned) continue;
        const free = groundUnits.filter(unit => !unit.assignedToFire && !unit.returningToBase && unit.currentWater > 0);
        if (free.length === 0) return;
        const nearest = free.reduce((a, b) => a.distance(marker) <= b.distance(marker) ? a : b);
        nearest.targetFire = marker.tree;
        nearest.assignedToFire = true;
        marker.assigned = true;
    }
}

// Whether the wind carries fire from one tree to the other. As in the NetLogo model, north wind means towards the north
function windAllows(from, to) {
    switch (document.getElementById('wind-direction').value) {
        case '1': return to.y < from.y;
        case '2': return to.x > from.x;
        case '3': return to.y > from.y;
        case '4': return to.x < from.x;
        default: return true;
    }
}

function spreadFire() {
    const spreadRate = parseInt(document.getElementById('fire-spread').value);
    trees.forEach(tree => {
        if (tree.state === 1 || tree.state === 2) {
            if (Math.random() * 100 < spreadRate) {
                // Find nearby healthy trees
                trees.forEach(other => {
                    if (other.state === 0) {
                        const dx = tree.x - other.x;
                        const dy = tree.y - other.y;
                        const dist = Math.sqrt(dx * dx + dy * dy);
                        if (dist < 30 && windAllows(tree, other)) {
                            other.state = 1;
                        }
                    }
                });
            }
        }
    });
}

function update() {
    if (!running) return;

    ticks++;

    trees.forEach(tree => tree.update());
    scouters.forEach(scouter => scouter.update());
    groundUnits.forEach(unit => unit.update());

    if (ticks % 10 === 0) {
        spreadFire();
    }

    // Auto-start fires
    if (document.getElementById('auto-start-fires').checked) {
        if (Math.random() * 100 < 2) { // 2% chance per tick
            const healthyTrees = trees.filter(t => t.state === 0);
            if (healthyTrees.length > 0) {
                const randomTree = healthyTrees[Math.floor(Math.random() * healthyTrees.length)];
                randomTree.state = 1;
                randomTree.burnTime = 0;
            }
        }
    }

    // Clean up fire markers for extinguished or burned out fires
    fireMarkers = fireMarkers.filter(marker => {
        if (marker.tree) {
            return marker.tree.state === 1 || marker.tree.state === 2;
        }
        return false;
    });
    sendTrucks();

    updateStats();
    draw();
}

// 60 steps in a second at most, also on faster screens
function frame(now) {
    if (!running) return;
    if (now - lastStep > 15) {
        lastStep = now;
        update();
    }
    animationId = requestAnimationFrame(frame);
}

function draw() {
    ctx.fillStyle = '#16291b';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw base
    ctx.fillStyle = '#c9b79c';
    ctx.fillRect(BASE_X - 24, BASE_Y - 24, 48, 48);

    // Draw trees
    trees.forEach(tree => tree.draw());

    // Draw fire markers
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    fireMarkers.forEach(marker => {
        ctx.beginPath();
        ctx.arc(marker.x, marker.y, 10, 0, Math.PI * 2);
        ctx.stroke();
    });

    // Draw agents
    scouters.forEach(scouter => scouter.draw());
    groundUnits.forEach(unit => unit.draw());
}

function updateStats() {
    document.getElementById('stat-time').textContent = ticks;
    document.getElementById('stat-total-trees').textContent = totalTrees;
    
    const healthy = trees.filter(t => t.state === 0).length;
    const burning = trees.filter(t => t.state === 1 || t.state === 2).length;
    const saved = trees.filter(t => t.state === 3).length;
    const burned = trees.filter(t => t.state === 4).length;
    
    document.getElementById('stat-healthy').textContent = healthy;
    document.getElementById('stat-burning').textContent = burning;
    document.getElementById('stat-saved').textContent = saved;
    document.getElementById('stat-burned').textContent = burned;
    
    // The bar above the numbers
    Object.entries({ healthy, burning, saved, burned }).forEach(([name, trees]) => {
        document.getElementById('bar-' + name).style.flexGrow = trees;
    });

    const survivalRate = totalTrees > 0 ? ((healthy + saved) / totalTrees * 100).toFixed(1) : 100;
    document.getElementById('stat-survival').textContent = survivalRate + '%';
    
    document.getElementById('stat-fires').textContent = fireDetections;
    document.getElementById('stat-water').textContent = waterUsed;
}

function toggleSimulation() {
    running = !running;
    document.getElementById('goBtn').textContent = running ? 'Pause' : 'Start';
    if (running) animationId = requestAnimationFrame(frame);
    else cancelAnimationFrame(animationId);
}

// A new forest with some settings changed, and the others as in the beginning
const wind = document.getElementById('wind-direction'), autoStart = document.getElementById('auto-start-fires');
function tryOut(values) {
    sliders.forEach(slider => {
        slider.value = values[slider.id] ?? slider.defaultValue;
        showValue(slider);
    });
    wind.value = values.wind ?? 0;
    autoStart.checked = false;
    setup();
    canvas.scrollIntoView({ block: 'center' });
    if (!running) toggleSimulation();
}

// Initialize
setup();
