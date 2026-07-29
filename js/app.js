/**
 * Bollae (볼래) Application Controller Logic
 * Username (아이디) & Password (비밀번호) Authentication,
 * Multi-device Access via Wi-Fi IP & QR Code, Cross-Device Sync Code, Card Swiping.
 */

document.addEventListener('DOMContentLoaded', async () => {
    if (window.lucide) {
        lucide.createIcons();
    }

    await window.appDB.init();

    let currentStudents = [];
    let currentSwipeIndex = 0;
    let activeMatchId = null;
    let activeChatStudent = null;
    let activeDetailStudent = null;
    let userProfile = await appDB.getCurrentUserProfile();
    let currentAvatarDataUrl = 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80';

    const signupScreen = document.getElementById('signup-screen');
    const headerLogoutBtn = document.getElementById('btn-header-logout');

    // Real-Time BroadcastChannel Event Listener
    if ('BroadcastChannel' in window) {
        const bc = new BroadcastChannel('bollae_channel');
        bc.onmessage = async (e) => {
            userProfile = await appDB.getCurrentUserProfile();
            if (userProfile) {
                await refreshStudentDeck();
                await refreshExploreGrid();
                await refreshLoungeList();
                await refreshMatchesAndChatList();
            }
        };
    }

    // --------------------------------------------------------------------------
    // MULTI-DEVICE WI-FI CONNECT & QR CODE MODAL
    // --------------------------------------------------------------------------
    const lanUrl = 'http://192.168.219.49:8080';
    const btnDeviceConnect = document.getElementById('btn-device-connect');
    const deviceModal = document.getElementById('device-modal');
    const modalLanUrl = document.getElementById('modal-lan-url');
    const modalQrImg = document.getElementById('modal-qr-img');
    const btnCloseDeviceModal = document.getElementById('btn-close-device-modal');

    btnDeviceConnect.addEventListener('click', () => {
        modalLanUrl.innerText = lanUrl;
        modalQrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(lanUrl)}`;
        deviceModal.classList.add('active');
    });

    btnCloseDeviceModal.addEventListener('click', () => {
        deviceModal.classList.remove('active');
    });

    // --------------------------------------------------------------------------
    // CROSS-DEVICE SYNC CODE (EXPORT & IMPORT)
    // --------------------------------------------------------------------------
    const syncModal = document.getElementById('sync-code-modal');
    const syncModalTitle = document.getElementById('sync-modal-title');
    const syncModalDesc = document.getElementById('sync-modal-desc');
    const syncCodeText = document.getElementById('sync-code-text');
    const btnSyncAction = document.getElementById('btn-sync-action');
    const btnCloseSyncModal = document.getElementById('btn-close-sync-modal');

    let currentSyncMode = 'export';

    document.getElementById('btn-export-code').addEventListener('click', async () => {
        currentSyncMode = 'export';
        syncModalTitle.innerText = '📱 다른 기기로 계정 동기화 코드';
        syncModalDesc.innerText = '아래 텍스트 코드를 복사하여 다른 스마트폰/브라우저에 붙여넣으세요!';
        
        const code = await appDB.exportAllData();
        syncCodeText.value = code;
        syncCodeText.readOnly = true;
        btnSyncAction.innerText = '클립보드에 코드 복사하기 📋';
        
        syncModal.classList.add('active');
    });

    document.getElementById('btn-import-code').addEventListener('click', () => {
        currentSyncMode = 'import';
        syncModalTitle.innerText = '📥 계정 동기화 코드 불러오기';
        syncModalDesc.innerText = '다른 기기에서 복사한 동기화 코드를 아래 상자에 붙여넣어주세요.';
        
        syncCodeText.value = '';
        syncCodeText.readOnly = false;
        btnSyncAction.innerText = '계정 동기화 실행 🚀';
        
        syncModal.classList.add('active');
    });

    btnCloseSyncModal.addEventListener('click', () => {
        syncModal.classList.remove('active');
    });

    btnSyncAction.addEventListener('click', async () => {
        if (currentSyncMode === 'export') {
            syncCodeText.select();
            navigator.clipboard.writeText(syncCodeText.value);
            alert('📋 동기화 코드가 클립보드에 복사되었습니다!');
            syncModal.classList.remove('active');
        } else {
            const inputCode = syncCodeText.value.trim();
            if (!inputCode) {
                alert('동기화 코드를 입력해 주세요!');
                return;
            }

            const success = await appDB.importAllData(inputCode);
            if (success) {
                userProfile = await appDB.getCurrentUserProfile();
                syncModal.classList.remove('active');
                closeAuthScreen();
                await initAppUI();
                alert('🎉 다른 기기의 계정과 데이터가 성공적으로 동기화되었습니다!');
            } else {
                alert('⚠️ 올바르지 않은 동기화 코드입니다. 코드를 다시 확인해주세요.');
            }
        }
    });

    // --------------------------------------------------------------------------
    // LOGIN & LOGOUT & AUTH SYSTEM
    // --------------------------------------------------------------------------
    if (!userProfile) {
        openAuthScreen();
    } else {
        closeAuthScreen();
        await initAppUI();
    }

    function openAuthScreen() {
        signupScreen.classList.add('active');
        if (headerLogoutBtn) headerLogoutBtn.style.display = 'none';
    }

    function closeAuthScreen() {
        signupScreen.classList.remove('active');
        if (headerLogoutBtn) headerLogoutBtn.style.display = 'flex';
    }

    // Auth Mode Switcher
    const btnTabSignup = document.getElementById('tab-btn-signup');
    const btnTabLogin = document.getElementById('tab-btn-login');
    const signupForm = document.getElementById('signup-form');
    const loginContainer = document.getElementById('login-container');

    btnTabSignup.addEventListener('click', () => {
        btnTabSignup.classList.add('active');
        btnTabLogin.classList.remove('active');
        signupForm.style.display = 'flex';
        loginContainer.style.display = 'none';
    });

    btnTabLogin.addEventListener('click', async () => {
        btnTabLogin.classList.add('active');
        btnTabSignup.classList.remove('active');
        signupForm.style.display = 'none';
        loginContainer.style.display = 'block';
        await renderRegisteredAccountsList();
    });

    // Handle ID & Password Credentials Login
    document.getElementById('login-credentials-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('login-username').value.trim();
        const password = document.getElementById('login-password').value;

        try {
            userProfile = await appDB.loginWithCredentials(username, password);
            closeAuthScreen();
            await initAppUI();
            alert(`🔑 ${userProfile.name}님 환영합니다! 로그인되었습니다.`);
            document.getElementById('login-username').value = '';
            document.getElementById('login-password').value = '';
        } catch (err) {
            alert(`⚠️ ${err.message}`);
        }
    });

    async function renderRegisteredAccountsList() {
        const listEl = document.getElementById('registered-accounts-list');
        listEl.innerHTML = '';

        const students = await appDB.getStudents();

        if (students.length === 0) {
            listEl.innerHTML = `
                <div style="text-align: center; color: var(--text-muted); padding: 20px; font-size: 0.85rem;">
                    가입된 회원 계정이 없습니다.<br>[📝 회원가입] 탭에서 가입해주세요!
                </div>
            `;
            return;
        }

        students.forEach(st => {
            const item = document.createElement('div');
            item.className = 'account-item';
            item.innerHTML = `
                <img src="${st.avatar}" alt="${st.name}">
                <div class="account-item-info">
                    <h4>${st.name} (${st.age}세, ${st.gender === 'female' ? '여' : '남'})</h4>
                    <p>${st.schoolName} ${st.grade} • ID: ${st.username || '기본'}</p>
                </div>
                <button class="btn-primary-sm" style="margin-left: auto;">선택 로그인</button>
            `;

            item.addEventListener('click', async () => {
                userProfile = await appDB.loginUser(st);
                closeAuthScreen();
                await initAppUI();
                alert(`🔑 ${st.name}님으로 선택 로그인되었습니다!`);
            });

            listEl.appendChild(item);
        });
    }

    // Logout Functionality
    async function handleLogout() {
        if (confirm('로그아웃하시겠습니까?')) {
            await appDB.logoutUser();
            userProfile = null;
            openAuthScreen();
            alert('🚪 성공적으로 로그아웃되었습니다.');
        }
    }

    if (headerLogoutBtn) {
        headerLogoutBtn.addEventListener('click', handleLogout);
    }
    document.getElementById('btn-logout-profile').addEventListener('click', handleLogout);

    // Profile Image File Upload Handler
    const signupAvatarFileInput = document.getElementById('signup-avatar-file');
    const signupAvatarPreview = document.getElementById('signup-avatar-preview');

    signupAvatarFileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (event) => {
                currentAvatarDataUrl = event.target.result;
                signupAvatarPreview.src = currentAvatarDataUrl;
            };
            reader.readAsDataURL(file);
        }
    });

    const editAvatarFileInput = document.getElementById('edit-avatar-file');
    const myProfileImg = document.getElementById('my-profile-img');

    editAvatarFileInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (file && userProfile) {
            const reader = new FileReader();
            reader.onload = async (event) => {
                const newAvatarUrl = event.target.result;
                myProfileImg.src = newAvatarUrl;
                userProfile.avatar = newAvatarUrl;
                await appDB.saveUserProfile(userProfile);
                alert('📸 프로필 이미지가 성공적으로 변경되었습니다!');
            };
            reader.readAsDataURL(file);
        }
    });

    // Handle Registration Form Submission with ID & Password
    document.getElementById('signup-form').addEventListener('submit', async (e) => {
        e.preventDefault();

        const username = document.getElementById('signup-username').value.trim();
        const password = document.getElementById('signup-password').value;
        const passwordConfirm = document.getElementById('signup-password-confirm').value;

        if (password !== passwordConfirm) {
            alert('⚠️ 비밀번호와 비밀번호 확인이 일치하지 않습니다.');
            return;
        }

        const name = document.getElementById('signup-name').value.trim();
        const gender = document.getElementById('signup-gender').value;
        const age = parseInt(document.getElementById('signup-age').value);
        const schoolType = document.getElementById('signup-school-type').value;
        const schoolName = document.getElementById('signup-school-name').value.trim();
        const grade = document.getElementById('signup-grade').value;
        const statusMsg = document.getElementById('signup-status-msg').value.trim() || '시험 끝나고 코노 갈 친구 구해요! 🎤';
        const bio = document.getElementById('signup-bio').value.trim() || '반가워요! 친해지면 텐션 높아집니다 ㅎㅎ';
        const interestsInput = document.getElementById('signup-interests').value.trim();
        const interests = interestsInput ? interestsInput.split(',').map(s => s.trim()).filter(Boolean) : ['K-POP', '열공/스터디', '코노'];

        const newProfile = {
            username,
            password,
            name,
            gender,
            age,
            schoolType,
            schoolName,
            grade,
            statusMsg,
            bio,
            interests,
            avatar: currentAvatarDataUrl,
            isVerified: true,
            verifiedBadge: `${schoolName} 클린 인증`
        };

        try {
            userProfile = await appDB.registerUser(newProfile);
            closeAuthScreen();
            await initAppUI();
            alert(`💖 ${name}님 (아이디: ${username}), 볼래(Bollae) 회원가입이 완료되었습니다!`);
        } catch (err) {
            alert(`⚠️ ${err.message}`);
        }
    });

    // --------------------------------------------------------------------------
    // MAIN APP INITIALIZATION
    // --------------------------------------------------------------------------
    async function initAppUI() {
        renderUserProfileUI(userProfile);
        populateProfileForm(userProfile);
        await refreshStudentDeck();
        await refreshExploreGrid();
        await refreshLoungeList();
        await refreshMatchesAndChatList();
        initFunFeatures();
    }

    // --------------------------------------------------------------------------
    // TAB SWITCHER NAVIGATION
    // --------------------------------------------------------------------------
    const navItems = document.querySelectorAll('.bottom-nav .nav-item');
    const viewSections = document.querySelectorAll('.view-section');

    navItems.forEach(item => {
        item.addEventListener('click', async () => {
            const targetId = item.getAttribute('data-target');
            
            navItems.forEach(nav => nav.classList.remove('active'));
            viewSections.forEach(sec => sec.classList.remove('active'));

            item.classList.add('active');
            document.getElementById(targetId).classList.add('active');

            if (targetId === 'explore-view') await refreshExploreGrid();
            if (targetId === 'lounge-view') await refreshLoungeList();
            if (targetId === 'chat-view') await refreshMatchesAndChatList();
            if (targetId === 'swipe-view') await refreshStudentDeck();
        });
    });

    // --------------------------------------------------------------------------
    // TAB 1: SWIPE CARD ENGINE & DRAG GESTURES
    // --------------------------------------------------------------------------
    async function refreshStudentDeck() {
        const deckContainer = document.getElementById('card-deck');
        deckContainer.innerHTML = '';

        const allStudents = await appDB.getStudents();
        currentStudents = allStudents.filter(s => s.name !== (userProfile ? userProfile.name : ''));

        if (currentStudents.length === 0) {
            deckContainer.innerHTML = `
                <div style="text-align: center; padding: 40px; color: var(--text-muted);">
                    <i data-lucide="user-plus" style="width: 48px; height: 48px; margin-bottom: 12px; color: var(--primary-pink);"></i>
                    <p style="font-weight: 700; color: #fff; margin-bottom: 6px;">등록된 다른 볼래 친구가 없습니다!</p>
                    <p style="font-size: 0.8rem; line-height: 1.4;">상단 스마트폰 연결 버튼이나 동기화 코드를 통해<br>다른 스마트폰과 계정을 연결해보세요!</p>
                </div>
            `;
            if (window.lucide) lucide.createIcons();
            return;
        }

        if (currentSwipeIndex >= currentStudents.length) {
            currentSwipeIndex = 0;
        }

        const student = currentStudents[currentSwipeIndex];
        if (!student) return;

        const cardEl = document.createElement('div');
        cardEl.className = 'student-card';
        cardEl.setAttribute('id', `card-${student.id}`);
        cardEl.innerHTML = `
            <img class="card-image-bg" src="${student.avatar}" alt="${student.name}">
            <div class="card-overlay"></div>
            <div class="card-badge-top">
                <span class="badge-school">${student.schoolName} ${student.grade}</span>
                ${student.isVerified ? `<span class="badge-verified"><i data-lucide="shield-check" style="width:12px;height:12px;"></i> 인증학생</span>` : ''}
            </div>
            <div class="card-info">
                <div class="card-name-row">
                    <span class="card-name">${student.name} (${student.age}세)</span>
                </div>
                <div class="card-status-msg">"${student.statusMsg}"</div>
                <div class="card-tags">
                    ${(student.interests || []).map(t => `<span class="tag-pill">#${t}</span>`).join('')}
                </div>
            </div>
        `;

        deckContainer.appendChild(cardEl);
        if (window.lucide) lucide.createIcons();

        initCardSwipePhysics(cardEl, student);

        cardEl.addEventListener('click', () => {
            if (!cardEl.isDragging) openStudentDetailModal(student);
        });
    }

    function initCardSwipePhysics(card, student) {
        let startX = 0, startY = 0, currentX = 0, currentY = 0;
        let isDragging = false;

        const onStart = (e) => {
            isDragging = true;
            card.isDragging = false;
            startX = e.type.includes('touch') ? e.touches[0].clientX : e.clientX;
            startY = e.type.includes('touch') ? e.touches[0].clientY : e.clientY;
            card.style.transition = 'none';
        };

        const onMove = (e) => {
            if (!isDragging) return;
            const x = e.type.includes('touch') ? e.touches[0].clientX : e.clientX;
            const y = e.type.includes('touch') ? e.touches[0].clientY : e.clientY;
            currentX = x - startX;
            currentY = y - startY;

            if (Math.abs(currentX) > 5) card.isDragging = true;

            const rotation = currentX * 0.08;
            card.style.transform = `translate(${currentX}px, ${currentY}px) rotate(${rotation}deg)`;
        };

        const onEnd = async () => {
            if (!isDragging) return;
            isDragging = false;
            card.style.transition = 'transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), opacity 0.3s ease';

            if (currentX > 110) {
                card.style.transform = `translate(400px, ${currentY}px) rotate(30deg)`;
                card.style.opacity = '0';
                setTimeout(() => handleSwipeAction('like', student), 250);
            } else if (currentX < -110) {
                card.style.transform = `translate(-400px, ${currentY}px) rotate(-30deg)`;
                card.style.opacity = '0';
                setTimeout(() => handleSwipeAction('pass', student), 250);
            } else {
                card.style.transform = 'translate(0, 0) rotate(0deg)';
            }
        };

        card.addEventListener('mousedown', onStart);
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onEnd);

        card.addEventListener('touchstart', onStart, { passive: true });
        window.addEventListener('touchmove', onMove, { passive: true });
        window.addEventListener('touchend', onEnd);
    }

    async function handleSwipeAction(action, student) {
        currentSwipeIndex++;
        const result = await appDB.recordLike(student.id, action);
        
        if (result.isMatch) {
            openMatchCelebrationModal(result.student);
        }

        refreshStudentDeck();
    }

    document.getElementById('btn-swipe-pass').addEventListener('click', () => {
        const student = currentStudents[currentSwipeIndex];
        if (student) handleSwipeAction('pass', student);
    });

    document.getElementById('btn-swipe-like').addEventListener('click', () => {
        const student = currentStudents[currentSwipeIndex];
        if (student) handleSwipeAction('like', student);
    });

    document.getElementById('btn-swipe-super').addEventListener('click', () => {
        const student = currentStudents[currentSwipeIndex];
        if (student) handleSwipeAction('superlike', student);
    });

    // --------------------------------------------------------------------------
    // TAB 2: EXPLORE & FILTER GRID
    // --------------------------------------------------------------------------
    const filterChips = document.querySelectorAll('#explore-filters .filter-chip');
    filterChips.forEach(chip => {
        chip.addEventListener('click', () => {
            filterChips.forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            refreshExploreGrid(chip.getAttribute('data-filter'));
        });
    });

    async function refreshExploreGrid(filterKey = 'all') {
        const gridContainer = document.getElementById('student-grid');
        gridContainer.innerHTML = '';
        let students = await appDB.getStudents();

        if (filterKey === 'high') students = students.filter(s => s.schoolType === '고등학교');
        if (filterKey === 'middle') students = students.filter(s => s.schoolType === '중학교');
        if (filterKey === 'female') students = students.filter(s => s.gender === 'female');
        if (filterKey === 'male') students = students.filter(s => s.gender === 'male');
        if (filterKey === 'study') students = students.filter(s => (s.interests || []).includes('열공/스터디'));

        if (students.length === 0) {
            gridContainer.innerHTML = `<div style="grid-column: span 2; text-align: center; color: var(--text-muted); padding: 30px; font-size: 0.85rem;">등록된 볼래 학생이 없습니다.</div>`;
            return;
        }

        students.forEach(st => {
            const item = document.createElement('div');
            item.className = 'grid-card';
            item.innerHTML = `
                <img class="grid-img" src="${st.avatar}" alt="${st.name}">
                <div class="grid-info">
                    <div class="grid-title">${st.name} (${st.age}세)</div>
                    <div class="grid-sub">${st.schoolName} ${st.grade}</div>
                </div>
            `;
            item.addEventListener('click', () => openStudentDetailModal(st));
            gridContainer.appendChild(item);
        });
    }

    // --------------------------------------------------------------------------
    // TAB 3: FUN FEATURES
    // --------------------------------------------------------------------------
    function initFunFeatures() {
        const cookieBtn = document.getElementById('btn-crack-cookie');
        const fortuneBox = document.getElementById('fortune-result-box');

        const fortunes = [
            '🥠 "오늘 독서실이나 매점에서 너의 마음을 흔들 짝꿍을 만날 확률 99%! 먼저 인사해볼래?"',
            '🥠 "오늘 짝꿍 스와이프를 하면 너랑 취향이 딱 맞는 인연이 나타난다! 💖"',
            '🥠 "다음 시험은 100점! 그리고 가장 친한 베프 짝꿍이 생길 운세입니다 💯"',
            '🥠 "볼래 앱에서 마음이 통한 친구에게 선톡해보세요! 좋은 일이 생깁니다 🌟"'
        ];

        cookieBtn.addEventListener('click', () => {
            const randomFortune = fortunes[Math.floor(Math.random() * fortunes.length)];
            fortuneBox.style.display = 'block';
            fortuneBox.innerHTML = randomFortune;
        });

        const quizChoices = document.querySelectorAll('.btn-quiz-choice');
        const quizResultBox = document.getElementById('quiz-result-box');

        quizChoices.forEach(btn => {
            btn.addEventListener('click', () => {
                const choice = btn.getAttribute('data-choice');
                quizResultBox.style.display = 'block';
                if (choice === 'A') {
                    quizResultBox.innerHTML = '⚡ [열공 벼락치기파 99% 매칭] 당신은 전날 모든 에너지를 쏟아붓는 열정파! 같이 밤샘 열공할 짝꿍을 추천해드려요 📖';
                } else {
                    quizResultBox.innerHTML = '⚡ [꿀잠 컨디션 조절파 99% 매칭] 푹 자야 시험도 잘 보는 여유파! 마음이 편안한 짝꿍을 추천해드려요 🛌';
                }
            });
        });
    }

    // --------------------------------------------------------------------------
    // TAB 4: LOUNGE BOARD
    // --------------------------------------------------------------------------
    async function refreshLoungeList() {
        const listContainer = document.getElementById('lounge-post-list');
        listContainer.innerHTML = '';
        const posts = await appDB.getLoungePosts();

        if (posts.length === 0) {
            listContainer.innerHTML = `<div style="text-align: center; color: var(--text-muted); padding: 40px; font-size: 0.85rem;">아직 라운지 게시글이 없습니다.<br>첫 글을 작성해보세요!</div>`;
            return;
        }

        posts.forEach(post => {
            const card = document.createElement('div');
            card.className = 'lounge-card';
            card.innerHTML = `
                <div class="lounge-author">
                    <img class="author-avatar" src="${post.authorAvatar}" alt="${post.authorName}">
                    <div class="author-info">
                        <h4>${post.authorName}</h4>
                        <span>${post.authorSchool} • ${post.createdAt}</span>
                    </div>
                    <span class="post-category">${post.category}</span>
                </div>
                <div class="post-title">${post.title}</div>
                <div class="post-content">${post.content}</div>
                <div class="post-footer">
                    <span>❤️ 좋아요 ${post.likes}</span>
                    <span>💬 댓글 ${post.commentsCount}</span>
                </div>
            `;
            listContainer.appendChild(card);
        });
    }

    document.getElementById('btn-open-lounge-write').addEventListener('click', () => {
        document.getElementById('lounge-write-modal').classList.add('active');
    });

    document.getElementById('btn-close-lounge-modal').addEventListener('click', () => {
        document.getElementById('lounge-write-modal').classList.remove('active');
    });

    document.getElementById('btn-submit-lounge-post').addEventListener('click', async () => {
        const cat = document.getElementById('input-lounge-category').value;
        const title = document.getElementById('input-lounge-title').value.trim();
        const content = document.getElementById('input-lounge-content').value.trim();

        if (!title || !content) {
            alert('제목과 내용을 모두 입력해주세요!');
            return;
        }

        const newPost = {
            id: `post_${Date.now()}`,
            authorName: userProfile ? userProfile.name : '무명학생',
            authorSchool: userProfile ? `${userProfile.schoolName} ${userProfile.grade}` : '학교',
            authorAvatar: userProfile ? userProfile.avatar : 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80',
            category: cat,
            title,
            content,
            createdAt: '방금 전',
            likes: 1,
            commentsCount: 0
        };

        await appDB.saveLoungePost(newPost);
        document.getElementById('lounge-write-modal').classList.remove('active');
        document.getElementById('input-lounge-title').value = '';
        document.getElementById('input-lounge-content').value = '';
        await refreshLoungeList();
    });

    // --------------------------------------------------------------------------
    // TAB 5: MATCHES & CHAT LIST
    // --------------------------------------------------------------------------
    async function refreshMatchesAndChatList() {
        const avatarsRow = document.getElementById('match-avatars-row');
        const chatListEl = document.getElementById('chat-conversation-list');
        avatarsRow.innerHTML = '';
        chatListEl.innerHTML = '';

        const matches = await appDB.getMatches();

        if (matches.length === 0) {
            avatarsRow.innerHTML = `<span style="font-size: 0.8rem; color: var(--text-muted); padding: 10px;">매칭된 짝꿍이 아직 없습니다. 카드를 스와이프해보세요!</span>`;
            chatListEl.innerHTML = `<div style="text-align: center; padding: 40px; color: var(--text-muted); font-size: 0.85rem;">대화 중인 볼래 짝꿍이 없어요.</div>`;
            return;
        }

        matches.forEach(m => {
            const item = document.createElement('div');
            item.className = 'match-item';
            item.innerHTML = `
                <div class="match-img-wrap">
                    <img src="${m.student.avatar}" alt="${m.student.name}">
                </div>
                <span class="match-name">${m.student.name}</span>
            `;
            item.addEventListener('click', () => openChatRoom(m));
            avatarsRow.appendChild(item);

            const chatRow = document.createElement('div');
            chatRow.className = 'chat-item';
            chatRow.innerHTML = `
                <img class="chat-avatar" src="${m.student.avatar}" alt="${m.student.name}">
                <div class="chat-detail">
                    <div class="chat-header-name">
                        <h4>${m.student.name}</h4>
                        <span class="chat-time">${m.lastTime}</span>
                    </div>
                    <div class="chat-preview">${m.lastMessage}</div>
                </div>
            `;
            chatRow.addEventListener('click', () => openChatRoom(m));
            chatListEl.appendChild(chatRow);
        });
    }

    async function openChatRoom(match) {
        activeMatchId = match.id;
        activeChatStudent = match.student;

        document.getElementById('chat-target-avatar').src = match.student.avatar;
        document.getElementById('chat-target-name').innerText = match.student.name;
        document.getElementById('chat-target-school').innerText = `${match.student.schoolName} ${match.student.grade}`;
        
        await renderChatMessages(match.id);

        document.getElementById('chat-room-screen').classList.add('active');
    }

    async function renderChatMessages(matchId) {
        const body = document.getElementById('chat-messages-body');
        body.innerHTML = '';
        const messages = await appDB.getMessages(matchId);

        if (messages.length === 0) {
            body.innerHTML = `
                <div style="text-align: center; color: var(--text-muted); font-size: 0.78rem; margin: 20px 0;">
                    🎉 볼래 매칭 성공! 대화를 시작해보세요.
                </div>
            `;
        } else {
            messages.forEach(msg => {
                const bubbleWrap = document.createElement('div');
                bubbleWrap.className = `msg-bubble-wrap ${msg.sender}`;
                bubbleWrap.innerHTML = `
                    <div class="msg-bubble">${msg.text}</div>
                    <span class="msg-time">${msg.time}</span>
                `;
                body.appendChild(bubbleWrap);
            });
        }

        body.scrollTop = body.scrollHeight;
    }

    document.getElementById('btn-close-chat').addEventListener('click', () => {
        document.getElementById('chat-room-screen').classList.remove('active');
        activeMatchId = null;
        activeChatStudent = null;
        refreshMatchesAndChatList();
    });

    document.getElementById('chat-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const inputEl = document.getElementById('chat-input-text');
        const text = inputEl.value.trim();
        if (!text || !activeMatchId) return;

        inputEl.value = '';
        await appDB.sendMessage(activeMatchId, 'me', text);
        await renderChatMessages(activeMatchId);
    });

    // --------------------------------------------------------------------------
    // MODALS: MATCH CELEBRATION & DETAIL VIEW & VERIFICATION
    // --------------------------------------------------------------------------
    function openMatchCelebrationModal(student) {
        activeChatStudent = student;
        document.getElementById('modal-match-avatar').src = student.avatar;
        document.getElementById('modal-match-name').innerText = student.name;
        document.getElementById('match-modal').classList.add('active');
    }

    document.getElementById('btn-close-match-modal').addEventListener('click', () => {
        document.getElementById('match-modal').classList.remove('active');
    });

    document.getElementById('btn-start-chat-now').addEventListener('click', async () => {
        document.getElementById('match-modal').classList.remove('active');
        const matchId = `match_${activeChatStudent.id}`;
        const match = { id: matchId, student: activeChatStudent };
        openChatRoom(match);
    });

    function openStudentDetailModal(student) {
        activeDetailStudent = student;
        document.getElementById('detail-img').src = student.avatar;
        document.getElementById('detail-name').innerText = `${student.name} (${student.age}세)`;
        document.getElementById('detail-school').innerText = `${student.schoolName} ${student.grade}`;
        document.getElementById('detail-bio').innerText = student.bio;
        
        const tagsContainer = document.getElementById('detail-tags');
        tagsContainer.innerHTML = (student.interests || []).map(t => `<span class="tag-pill">#${t}</span>`).join('');

        document.getElementById('detail-modal').classList.add('active');
    }

    document.getElementById('btn-close-detail').addEventListener('click', () => {
        document.getElementById('detail-modal').classList.remove('active');
    });

    document.getElementById('btn-detail-like').addEventListener('click', async () => {
        if (activeDetailStudent) {
            document.getElementById('detail-modal').classList.remove('active');
            handleSwipeAction('like', activeDetailStudent);
        }
    });

    // --------------------------------------------------------------------------
    // TAB 6: PROFILE EDIT & VERIFICATION
    // --------------------------------------------------------------------------
    function renderUserProfileUI(profile) {
        if (!profile) return;
        document.getElementById('my-profile-img').src = profile.avatar;
        document.getElementById('my-profile-name').innerHTML = `${profile.name} <span style="font-size: 0.9rem; color: var(--primary-pink);">(${profile.age}세, ${profile.gender === 'female' ? '여학생' : '남학생'})</span>`;
        document.getElementById('my-profile-school').innerText = `${profile.schoolName} ${profile.grade} • ID: ${profile.username || '없음'}`;

        const bannerBox = document.getElementById('verify-banner-box');
        const titleEl = document.getElementById('verify-status-title');
        const descEl = document.getElementById('verify-status-desc');

        if (profile.isVerified) {
            titleEl.innerText = `${profile.verifiedBadge || '학생증 인증 완료'} 🛡️`;
            descEl.innerText = '인증된 신뢰할 수 있는 학생입니다.';
            bannerBox.style.borderColor = 'rgba(0, 230, 118, 0.4)';
        } else {
            titleEl.innerText = '학생증 인증 미완료 ⚠️';
            descEl.innerText = '학생증을 인증하면 볼래 신뢰 배지가 발급됩니다.';
            bannerBox.style.borderColor = 'rgba(255, 183, 3, 0.4)';
        }
    }

    function populateProfileForm(profile) {
        if (!profile) return;
        document.getElementById('input-name').value = profile.name || '';
        document.getElementById('input-gender').value = profile.gender || 'female';
        document.getElementById('input-age').value = profile.age || 17;
        document.getElementById('input-school-type').value = profile.schoolType || '고등학교';
        document.getElementById('input-school-name').value = profile.schoolName || '';
        document.getElementById('input-grade').value = profile.grade || '2학년';
        document.getElementById('input-status-msg').value = profile.statusMsg || '';
        document.getElementById('input-bio').value = profile.bio || '';
        document.getElementById('input-interests').value = (profile.interests || []).join(', ');
    }

    document.getElementById('profile-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const updatedProfile = {
            ...userProfile,
            name: document.getElementById('input-name').value.trim(),
            gender: document.getElementById('input-gender').value,
            age: parseInt(document.getElementById('input-age').value),
            schoolType: document.getElementById('input-school-type').value,
            schoolName: document.getElementById('input-school-name').value.trim(),
            grade: document.getElementById('input-grade').value,
            statusMsg: document.getElementById('input-status-msg').value.trim(),
            bio: document.getElementById('input-bio').value.trim(),
            interests: document.getElementById('input-interests').value.split(',').map(s => s.trim()).filter(Boolean)
        };

        userProfile = await appDB.saveUserProfile(updatedProfile);
        renderUserProfileUI(userProfile);
        alert('프로필이 성공적으로 수정 저장되었습니다!');
    });

    const openVerifyModal = () => {
        document.getElementById('modal-verify-school').innerText = userProfile ? userProfile.schoolName : '학교명';
        document.getElementById('verify-modal').classList.add('active');
    };

    document.getElementById('btn-verify-badge').addEventListener('click', openVerifyModal);
    document.getElementById('btn-trigger-verify').addEventListener('click', openVerifyModal);

    document.getElementById('btn-close-verify').addEventListener('click', () => {
        document.getElementById('verify-modal').classList.remove('active');
    });

    document.getElementById('btn-do-verify').addEventListener('click', async () => {
        if (userProfile) {
            userProfile.isVerified = true;
            userProfile.verifiedBadge = `${userProfile.schoolName || '학생'} 클린 인증`;
            await appDB.saveUserProfile(userProfile);
            renderUserProfileUI(userProfile);
            document.getElementById('verify-modal').classList.remove('active');
            alert(`🎉 [${userProfile.verifiedBadge}] 배지가 발급되었습니다!`);
        }
    });
});
