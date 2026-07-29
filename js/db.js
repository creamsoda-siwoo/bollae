/**
 * Bollae (볼래) Database Module (IndexedDB & LocalStorage fallback)
 * Username (아이디) & Password (비밀번호) Authentication, Custom profile photo,
 * Multi-device account login and Cross-Session sync.
 */

const DB_NAME = 'BollaeDB_PureLocal';
const DB_VERSION = 4;

class BollaeDB {
    constructor() {
        this.db = null;
        this.broadcast = null;
        if ('BroadcastChannel' in window) {
            this.broadcast = new BroadcastChannel('bollae_channel');
        }
    }

    async init() {
        return new Promise((resolve) => {
            if (!window.indexedDB) {
                console.warn('IndexedDB not supported, using LocalStorage fallback.');
                this.initLocalStorage();
                resolve(true);
                return;
            }

            const request = indexedDB.open(DB_NAME, DB_VERSION);

            request.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains('userProfile')) {
                    db.createObjectStore('userProfile', { keyPath: 'id' });
                }
                if (!db.objectStoreNames.contains('students')) {
                    db.createObjectStore('students', { keyPath: 'id' });
                }
                if (!db.objectStoreNames.contains('likes')) {
                    db.createObjectStore('likes', { keyPath: 'id', autoIncrement: true });
                }
                if (!db.objectStoreNames.contains('matches')) {
                    db.createObjectStore('matches', { keyPath: 'id' });
                }
                if (!db.objectStoreNames.contains('messages')) {
                    db.createObjectStore('messages', { keyPath: 'id', autoIncrement: true });
                }
                if (!db.objectStoreNames.contains('loungePosts')) {
                    db.createObjectStore('loungePosts', { keyPath: 'id' });
                }
            };

            request.onsuccess = (e) => {
                this.db = e.target.result;
                resolve(true);
            };

            request.onerror = (e) => {
                console.error('IndexedDB Error:', e.target.error);
                this.initLocalStorage();
                resolve(true);
            };
        });
    }

    notifySync(type, data) {
        if (this.broadcast) {
            this.broadcast.postMessage({ type, data, timestamp: Date.now() });
        }
    }

    initLocalStorage() {
        if (!localStorage.getItem('bollae_students')) {
            localStorage.setItem('bollae_students', JSON.stringify([]));
        }
        if (!localStorage.getItem('bollae_loungePosts')) {
            localStorage.setItem('bollae_loungePosts', JSON.stringify([]));
        }
        if (!localStorage.getItem('bollae_likes')) {
            localStorage.setItem('bollae_likes', JSON.stringify([]));
        }
        if (!localStorage.getItem('bollae_matches')) {
            localStorage.setItem('bollae_matches', JSON.stringify([]));
        }
        if (!localStorage.getItem('bollae_messages')) {
            localStorage.setItem('bollae_messages', JSON.stringify([]));
        }
    }

    // --- USER PROFILE & LOGIN / LOGOUT ---
    async getCurrentUserProfile() {
        if (!this.db) {
            const data = localStorage.getItem('bollae_userProfile');
            return data ? JSON.parse(data) : null;
        }
        return new Promise((resolve) => {
            const tx = this.db.transaction('userProfile', 'readonly');
            const store = tx.objectStore('userProfile');
            const req = store.get('current_me');
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => resolve(null);
        });
    }

    async registerUser(profile) {
        const students = await this.getStudents();
        
        // Duplicate Username Check
        if (students.some(s => s.username && s.username.toLowerCase() === profile.username.toLowerCase())) {
            throw new Error('이미 사용 중인 아이디입니다.');
        }

        const uId = `user_${Date.now()}`;
        profile.id = uId;
        profile.registeredAt = new Date().toISOString();
        
        const activeCopy = { ...profile, id: 'current_me', originalId: uId };

        if (!this.db) {
            localStorage.setItem('bollae_userProfile', JSON.stringify(activeCopy));
            const list = JSON.parse(localStorage.getItem('bollae_students') || '[]');
            list.push(profile);
            localStorage.setItem('bollae_students', JSON.stringify(list));
        } else {
            const tx1 = this.db.transaction('userProfile', 'readwrite');
            tx1.objectStore('userProfile').put(activeCopy);

            const tx2 = this.db.transaction('students', 'readwrite');
            tx2.objectStore('students').put(profile);
        }

        this.notifySync('USER_REGISTERED', profile);
        return activeCopy;
    }

    async loginWithCredentials(username, password) {
        const students = await this.getStudents();
        const target = students.find(s => s.username && s.username.toLowerCase() === username.toLowerCase());

        if (!target) {
            throw new Error('존재하지 않는 아이디입니다.');
        }

        if (target.password !== password) {
            throw new Error('비밀번호가 올바르지 않습니다.');
        }

        return await this.loginUser(target);
    }

    async loginUser(targetStudent) {
        const activeCopy = { ...targetStudent, id: 'current_me', originalId: targetStudent.id };

        if (!this.db) {
            localStorage.setItem('bollae_userProfile', JSON.stringify(activeCopy));
        } else {
            const tx = this.db.transaction('userProfile', 'readwrite');
            tx.objectStore('userProfile').put(activeCopy);
        }
        this.notifySync('USER_LOGGED_IN', activeCopy);
        return activeCopy;
    }

    async logoutUser() {
        if (!this.db) {
            localStorage.removeItem('bollae_userProfile');
        } else {
            const tx = this.db.transaction('userProfile', 'readwrite');
            tx.objectStore('userProfile').delete('current_me');
        }
        this.notifySync('USER_LOGGED_OUT', null);
    }

    async saveUserProfile(profile) {
        profile.id = 'current_me';
        profile.updatedAt = new Date().toISOString();

        if (!this.db) {
            localStorage.setItem('bollae_userProfile', JSON.stringify(profile));
            if (profile.originalId) {
                const students = JSON.parse(localStorage.getItem('bollae_students') || '[]');
                const idx = students.findIndex(s => s.id === profile.originalId);
                if (idx >= 0) {
                    students[idx] = { ...profile, id: profile.originalId };
                    localStorage.setItem('bollae_students', JSON.stringify(students));
                }
            }
        } else {
            const tx = this.db.transaction('userProfile', 'readwrite');
            tx.objectStore('userProfile').put(profile);

            if (profile.originalId) {
                const txSt = this.db.transaction('students', 'readwrite');
                txSt.objectStore('students').put({ ...profile, id: profile.originalId });
            }
        }
        this.notifySync('PROFILE_UPDATED', profile);
        return profile;
    }

    // --- REGISTERED STUDENTS ---
    async getStudents() {
        if (!this.db) {
            const data = localStorage.getItem('bollae_students');
            return data ? JSON.parse(data) : [];
        }
        return new Promise((resolve) => {
            const tx = this.db.transaction('students', 'readonly');
            const store = tx.objectStore('students');
            const req = store.getAll();
            req.onsuccess = () => resolve(req.result || []);
            req.onerror = () => resolve([]);
        });
    }

    // --- CROSS-DEVICE EXPORT & IMPORT ---
    async exportAllData() {
        const userProfile = await this.getCurrentUserProfile();
        const students = await this.getStudents();
        const matches = await this.getMatches();
        const loungePosts = await this.getLoungePosts();

        const bundle = {
            version: 2,
            exportDate: new Date().toISOString(),
            userProfile,
            students,
            matches,
            loungePosts
        };

        return btoa(unescape(encodeURIComponent(JSON.stringify(bundle))));
    }

    async importAllData(codeString) {
        try {
            const jsonStr = decodeURIComponent(escape(atob(codeString.trim())));
            const bundle = JSON.parse(jsonStr);

            if (bundle.students && Array.isArray(bundle.students)) {
                for (const st of bundle.students) {
                    await this.registerUserDirect(st);
                }
            }

            if (bundle.userProfile) {
                await this.loginUser(bundle.userProfile);
            }

            if (bundle.loungePosts && Array.isArray(bundle.loungePosts)) {
                for (const post of bundle.loungePosts) {
                    await this.saveLoungePost(post);
                }
            }

            return true;
        } catch (e) {
            console.error('Import error:', e);
            return false;
        }
    }

    async registerUserDirect(profile) {
        if (!this.db) {
            const students = JSON.parse(localStorage.getItem('bollae_students') || '[]');
            if (!students.some(s => s.id === profile.id)) {
                students.push(profile);
                localStorage.setItem('bollae_students', JSON.stringify(students));
            }
        } else {
            const tx = this.db.transaction('students', 'readwrite');
            tx.objectStore('students').put(profile);
        }
    }

    // --- LIKES & MATCHES ---
    async recordLike(studentId, action = 'like') {
        const record = { studentId, action, timestamp: new Date().toISOString() };
        if (!this.db) {
            const likes = JSON.parse(localStorage.getItem('bollae_likes') || '[]');
            likes.push(record);
            localStorage.setItem('bollae_likes', JSON.stringify(likes));
        } else {
            const tx = this.db.transaction('likes', 'readwrite');
            tx.objectStore('likes').add(record);
        }

        if (action === 'like' || action === 'superlike') {
            const students = await this.getStudents();
            const student = students.find(s => s.id === studentId);
            if (student) {
                await this.createMatch(student);
                return { isMatch: true, student };
            }
        }
        return { isMatch: false };
    }

    async createMatch(student) {
        const matchRecord = {
            id: `match_${student.id}`,
            studentId: student.id,
            student: student,
            createdAt: new Date().toISOString(),
            lastMessage: '볼래! 짝꿍 매칭이 완료되었습니다. 대화를 시작하세요 💖',
            lastTime: '방금 전'
        };
        if (!this.db) {
            const matches = JSON.parse(localStorage.getItem('bollae_matches') || '[]');
            if (!matches.some(m => m.studentId === student.id)) {
                matches.unshift(matchRecord);
                localStorage.setItem('bollae_matches', JSON.stringify(matches));
            }
        } else {
            const tx = this.db.transaction('matches', 'readwrite');
            tx.objectStore('matches').put(matchRecord);
        }
        return matchRecord;
    }

    async getMatches() {
        if (!this.db) {
            return JSON.parse(localStorage.getItem('bollae_matches') || '[]');
        }
        return new Promise((resolve) => {
            const tx = this.db.transaction('matches', 'readonly');
            const store = tx.objectStore('matches');
            const req = store.getAll();
            req.onsuccess = () => resolve(req.result || []);
            req.onerror = () => resolve([]);
        });
    }

    // --- CHAT MESSAGES ---
    async getMessages(matchId) {
        if (!this.db) {
            const msgs = JSON.parse(localStorage.getItem('bollae_messages') || '[]');
            return msgs.filter(m => m.matchId === matchId);
        }
        return new Promise((resolve) => {
            const tx = this.db.transaction('messages', 'readonly');
            const store = tx.objectStore('messages');
            const req = store.getAll();
            req.onsuccess = () => {
                const list = (req.result || []).filter(m => m.matchId === matchId);
                resolve(list);
            };
            req.onerror = () => resolve([]);
        });
    }

    async sendMessage(matchId, sender, text) {
        const msg = {
            matchId,
            sender,
            text,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            timestamp: Date.now()
        };
        if (!this.db) {
            const msgs = JSON.parse(localStorage.getItem('bollae_messages') || '[]');
            msgs.push(msg);
            localStorage.setItem('bollae_messages', JSON.stringify(msgs));
        } else {
            const tx = this.db.transaction('messages', 'readwrite');
            tx.objectStore('messages').add(msg);
        }

        const matches = await this.getMatches();
        const m = matches.find(item => item.id === matchId);
        if (m) {
            m.lastMessage = text;
            m.lastTime = '방금 전';
            if (!this.db) {
                localStorage.setItem('bollae_matches', JSON.stringify(matches));
            } else {
                const tx = this.db.transaction('matches', 'readwrite');
                tx.objectStore('matches').put(m);
            }
        }
        return msg;
    }

    // --- LOUNGE POSTS ---
    async getLoungePosts() {
        if (!this.db) {
            return JSON.parse(localStorage.getItem('bollae_loungePosts') || '[]');
        }
        return new Promise((resolve) => {
            const tx = this.db.transaction('loungePosts', 'readonly');
            const store = tx.objectStore('loungePosts');
            const req = store.getAll();
            req.onsuccess = () => resolve(req.result || []);
            req.onerror = () => resolve([]);
        });
    }

    async saveLoungePost(post) {
        if (!this.db) {
            const posts = await this.getLoungePosts();
            posts.unshift(post);
            localStorage.setItem('bollae_loungePosts', JSON.stringify(posts));
            return post;
        }
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction('loungePosts', 'readwrite');
            const store = tx.objectStore('loungePosts');
            const req = store.put(post);
            req.onsuccess = () => resolve(post);
            req.onerror = (e) => reject(e.target.error);
        });
    }
}

window.appDB = new BollaeDB();
