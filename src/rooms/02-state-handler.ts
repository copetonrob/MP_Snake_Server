import { Room, Client } from "colyseus";
import { Schema, type, MapSchema, ArraySchema } from "@colyseus/schema";

export class Food extends Schema {
    @type("uint32") id = 0;
    @type("number") x = Math.floor(Math.random() * 128 - 64);
    @type("number") z = Math.floor(Math.random() * 128 - 64);
}

export class Player extends Schema {
    @type("number") pX = Math.floor(Math.random() * 128 - 64);
    @type("number") pZ = Math.floor(Math.random() * 128 - 64);

    @type("uint8") seg = 0;
    @type("uint16") score = 0;
    @type("uint8") skin = Math.floor(Math.random() * 8);
    @type("uint8") model = Math.floor(Math.random() * 3);
}

export class State extends Schema {
    @type({ map: Player })
    players = new MapSchema<Player>();

    @type ([Food]) apples = new ArraySchema<Food>();

    appleId = 0;
    gameOverIds = [];

    createFood()
    {
        const apple = new Food();
        apple.id = this.appleId;
        this.appleId++;
        this.apples.push(apple);
    }

    collectFood(player : Player, data : any)
    {
        const apple = this.apples.find((value) => value.id === data.id);
        if (apple === undefined) return;

        apple.x = Math.floor(Math.random() * 128 - 64);
        apple.z = Math.floor(Math.random() * 128 - 64);

        player.score++;
        player.seg = Math.min(Math.floor(player.score / 3), 250);
    }

    something = "This attribute won't be sent to the client-side";

    createPlayer(sessionId: string, data: any) {
        const player = new Player();
        this.players.set(sessionId, player);
    }

    removePlayer(sessionId: string) {
        if (this.players.has(sessionId)) {
            this.players.delete(sessionId);
        }
    }

    movePlayer (sessionId: string, data: any) {
        const player = this.players.get(sessionId);
        player.pX = data.pX;
        player.pZ = data.pZ;
    }

    gameOver(payload)
    {
        const msg = typeof payload === "string" ? payload : JSON.stringify(payload);
        const data = JSON.parse(msg) as SegmentPositions;

        const victimId = data.id;

        const gameOverId = this.gameOverIds.find((value) => value.id === victimId);
        if (gameOverId !== undefined) return;

        this.gameOverIds.push(victimId);
        this.clearGameOverIdsAfterDelay(victimId);

        const segments = data.sp.map(p => ({
        x: p.x / 100,
        z: p.z / 100,
        }));

        this.removePlayer(victimId);

        console.log(
        `gameOver received victim=${victimId}, segments=${segments.length}`
        );

        //DropFoodFromTail
        for (let i = 0; i < data.sp.length; i++)
        {
            const apple = new Food();
            apple.id = this.appleId;
            this.appleId++;
            apple.x = segments[i].x;
            apple.z = segments[i].z;
            this.apples.push(apple);
        }
    }

    async clearGameOverIdsAfterDelay(id)
    {
        await new Promise(resolve => setTimeout(resolve, 10000));
        const index = this.gameOverIds.findIndex((value) => value === id);
        if (index <= -1) return;
        this.gameOverIds.splice(index, 1);
    }
}

export class StateHandlerRoom extends Room<State> {
    maxClients = 40;
    startFoodCount = 100;

    onCreate (options) {
        this.setState(new State());

        this.onMessage("move", (client, data) => {
            this.state.movePlayer(client.sessionId, data);
        });

        this.onMessage("pick", (client, data) => 
        {
            const player = this.state.players.get(client.sessionId);
            this.state.collectFood(player, data);
        });

        this.onMessage("gameOver", (client, payload) => {
        try {
            this.state.gameOver(payload);
        } catch (e) {
            console.warn("Bad gameOver payload:", payload, e);
        }
        });

        for (let i = 0; i < this.startFoodCount; i++){ this.state.createFood(); }
    }

    onAuth(client, options, req) {
        return true;
    }

    onJoin (client: Client, data: any) {
        this.state.createPlayer(client.sessionId, data);
    }

    onLeave (client) {
        this.state.removePlayer(client.sessionId);
    }

    onDispose () {
        console.log("Dispose StateHandlerRoom");
    }

}

type SegmentPosition = { x: number; z: number };
type SegmentPositions = { id: string; sp: SegmentPosition[] };