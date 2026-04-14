/* window.js
 *
 * Copyright 2026 Julian Sparber
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import GObject from 'gi://GObject';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import Gdk from 'gi://Gdk';
import Adw from 'gi://Adw';
import P2panda from 'gi://P2panda';


Gio._promisify(P2panda.Node.prototype, 'spawn_async',
    'spawn_finish');
Gio._promisify(P2panda.Topic.prototype, 'spawn_async',
    'spawn_finish');
Gio._promisify(P2panda.Topic.prototype, 'publish_async',
    'publish_finish');
Gio._promisify(Gdk.Clipboard.prototype, 'read_text_async',
    'read_text_finish');

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const ClippyWindow = GObject.registerClass({
    GTypeName: 'ClippyWindow',
    Template: 'resource:///cx/modal/clippy/window.ui',
    InternalChildren: ['listbox', 'overlay'],
}, class ClippyWindow extends Adw.ApplicationWindow {
    constructor(application) {
        super({ application });

        const action_paste = new Gio.SimpleAction({
            name: "paste",
        });
        this.add_action(action_paste);
        action_paste.connect("activate", () => {
            this.paste_from_clipboard().catch(console.error);
        });
        application.set_accels_for_action("win.paste", ["<Control>V"]);

        this.setup_node().catch(console.error);
    }

    async setup_node() {
        const network_id = P2panda.NetworkId.new_from_data(hexToBytes("fc80e4ba616375a718f1328569ef6ca08b9511e528eedf49632cdbb289cb2ad7"));
        const topic_id = P2panda.TopicId.new_from_data(hexToBytes("fc80e4ba616375a718f1328569ef6ca08b9511e528eedf49632cdbb289cb2ad7"));
        const private_key = new P2panda.PrivateKey();
        const relay_url = GLib.Uri.parse('https://euc1-1.relay.n0.iroh-canary.iroh.link/', 0);
        const node_id = P2panda.NodeId.new_from_data(hexToBytes("1f0b011f44ad611a0b48a3282d66bf7f97c3bded2323f5cdebbc5b1d2c3f830f"), relay_url);

        const node = new P2panda.Node({private_key, network_id, relay_url, bootstrap: node_id, mdns_mode: P2panda.MdnsDiscoveryMode.PASSIVE});
        await node.spawn_async(null);
        this._topic = new P2panda.Topic({node, topic_id, flags: P2panda.TopicFlags.PERSISTENT | P2panda.TopicFlags.FROM_START})
        await this._topic.spawn_async(null);

        this._topic.connect('message', (topic, public_key, datetime, bytes) => {
            let message = decoder.decode(bytes);
            print("We got a message", message);
            this.add_paste(message, datetime);
        });
    }

    async paste_from_clipboard() {
        try {
            const clipboard = this.get_clipboard();
            const text = await clipboard.read_text_async(null);

            let bytes = new GLib.Bytes(encoder.encode(text));
            await this._topic.publish_async(bytes, false, null);
        } catch (error) {
            const toast = new Adw.Toast ({ title: "Failed to paste clipboard: Only text is allowed"});
            this._overlay.add_toast(toast);
        }
    }

    add_paste(text, datetime) {
        const subtitle = datetime.to_local().format("%B %-e %Y at %H:%M");
        const row = new Adw.ActionRow({subtitle, title: text, selectable: false});
        row.add_prefix(new Gtk.Image({icon_name: "system-users-symbolic"}));
        const copy_button = new Gtk.Button({icon_name: "edit-copy-symbolic", valign: Gtk.Align.CENTER});
        copy_button.connect("clicked", (button) => {
            const clipboard = button.get_clipboard();
            clipboard.set(text);
        });
        row.add_suffix(copy_button);
        this._listbox.append(row);
    }
});

function hexToBytes(hex) {
    let bytes = [];
    for (let c = 0; c < hex.length; c += 2)
        bytes.push(parseInt(hex.substr(c, 2), 16));
    return bytes;
}