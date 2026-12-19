#import "NDDiscord.h"
#include <execinfo.h>
#include <signal.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include <fcntl.h>
#include <time.h>

static int gLogFd = -1;
static void NDLogRaw(const char *s) {
    if (gLogFd < 0) return;
    char ts[32]; time_t t = time(NULL); struct tm tmv; localtime_r(&t, &tmv); strftime(ts, sizeof ts, "%H:%M:%S ", &tmv);
    write(gLogFd, ts, strlen(ts)); write(gLogFd, s, strlen(s)); write(gLogFd, "\n", 1);
}
static void NDSignal(int sig) {
    char buf[64]; snprintf(buf, sizeof buf, "CRASH: signal %d", sig); NDLogRaw(buf);
    void *frames[64]; int n = backtrace(frames, 64);
    if (gLogFd >= 0) backtrace_symbols_fd(frames, n, gLogFd);
    signal(sig, SIG_DFL); raise(sig);
}
static void NDException(NSException *e) {
    NSString *s = [NSString stringWithFormat:@"CRASH: %@: %@\n%@", e.name, e.reason, [e.callStackSymbols componentsJoinedByString:@"\n"]];
    NDLogRaw(s.UTF8String);
}

#if __has_include(<discord_partner_sdk/discordpp.h>)
#define ND_HAS_DISCORD 1
#define DISCORDPP_IMPLEMENTATION
#include <discord_partner_sdk/discordpp.h>
#include <memory>
#include <string>
static NSString *ND(const std::string &s) { return [NSString stringWithUTF8String:s.c_str()] ?: @""; }
#else
#define ND_HAS_DISCORD 0
#endif


@implementation NDDiscord {
#if ND_HAS_DISCORD
    std::shared_ptr<discordpp::Client> _client;
    uint64_t _appId;
    BOOL _useListening;
#endif
}

+ (BOOL)available { return ND_HAS_DISCORD ? YES : NO; }

+ (NSString *)logPath {
    NSString *dir = NSSearchPathForDirectoriesInDomains(NSCachesDirectory, NSUserDomainMask, YES).firstObject;
    return [dir stringByAppendingPathComponent:@"discord.log"];
}

+ (void)log:(NSString *)line { NDLogRaw(line.UTF8String ?: ""); }

+ (void)installCrashLogging {
    NSString *path = [self logPath];
    // keep the log small: start over when it passes 200 KB
    NSDictionary *attrs = [[NSFileManager defaultManager] attributesOfItemAtPath:path error:nil];
    int flags = O_WRONLY | O_CREAT | O_APPEND;
    if ([attrs fileSize] > 200 * 1024) flags |= O_TRUNC;
    gLogFd = open(path.fileSystemRepresentation, flags, 0644);
    NDLogRaw("---- app started ----");
    NSSetUncaughtExceptionHandler(&NDException);
    int sigs[] = {SIGABRT, SIGSEGV, SIGBUS, SIGILL, SIGTRAP, SIGFPE};
    for (int i = 0; i < 6; i++) signal(sigs[i], NDSignal);
}

+ (instancetype)shared {
    static NDDiscord *s; static dispatch_once_t once;
    dispatch_once(&once, ^{ s = [NDDiscord new]; });
    return s;
}

- (void)emit:(NSString *)status {
    NDLogRaw([@"status: " stringByAppendingString:status].UTF8String);
    void (^cb)(NSString *) = self.onStatus;
    if (cb) dispatch_async(dispatch_get_main_queue(), ^{ cb(status); });
}

#if ND_HAS_DISCORD

- (void)startWithAppId:(NSString *)appId {
    uint64_t parsed = strtoull(appId.UTF8String, nullptr, 10);
    if (!parsed) { [self emit:@"error: no application ID"]; return; }
    if (_client && _appId == parsed) return;
    _appId = parsed;
    _useListening = YES;
    _client = std::make_shared<discordpp::Client>();
    _client->SetApplicationId(_appId);
    __weak NDDiscord *weakSelf = self;
    _client->AddLogCallback([](std::string message, discordpp::LoggingSeverity severity) {
        std::string line = "sdk: " + message;
        NDLogRaw(line.c_str());
    }, discordpp::LoggingSeverity::Info);
    _client->SetStatusChangedCallback([weakSelf](discordpp::Client::Status status, discordpp::Client::Error error, int32_t detail) {
        NDDiscord *me = weakSelf; if (!me) return;
        if (status == discordpp::Client::Status::Ready) [me emit:@"ready"];
        else if (error != discordpp::Client::Error::None)
            [me emit:[NSString stringWithFormat:@"error: %@ (%d)", ND(discordpp::Client::ErrorToString(error)), detail]];
        else if (status == discordpp::Client::Status::Disconnected) [me emit:@"disconnected"];
        else [me emit:@"connecting"];
    });
    _client->SetTokenExpirationCallback([weakSelf]() {
        NDDiscord *me = weakSelf; if (!me || !me.onTokenExpiring) return;
        void (^cb)(void) = me.onTokenExpiring;
        dispatch_async(dispatch_get_main_queue(), cb);
    });
}

- (void)handleTokens:(discordpp::ClientResult const &)result access:(std::string const &)access refresh:(std::string const &)refresh expiresIn:(int32_t)expiresIn {
    NDLogRaw("step: token reply");
    if (!result.Successful()) { [self emit:[@"error: " stringByAppendingString:ND(result.Error())]]; return; }
    NSString *a = ND(access), *r = ND(refresh);
    void (^cb)(NSString *, NSString *, NSInteger) = self.onTokens;
    if (cb) dispatch_async(dispatch_get_main_queue(), ^{ cb(a, r, expiresIn); });
    [self connectWithAccessToken:a];
}

- (void)authorize {
    if (!_client) { [self emit:@"error: not started"]; return; }
    auto verifier = _client->CreateAuthorizationCodeVerifier();
    discordpp::AuthorizationArgs args;
    args.SetClientId(_appId);
    args.SetScopes(discordpp::Client::GetDefaultPresenceScopes());
    args.SetCodeChallenge(verifier.Challenge());
    auto client = _client; uint64_t appId = _appId;
    __weak NDDiscord *weakSelf = self;
    [self emit:@"connecting"];
    _client->Authorize(args, [weakSelf, client, appId, verifier](discordpp::ClientResult result, std::string code, std::string redirectUri) {
        NDDiscord *me = weakSelf; if (!me) return;
        NDLogRaw("step: authorize finished");
        if (!result.Successful()) { [me emit:[@"error: " stringByAppendingString:ND(result.Error())]]; return; }
        NDLogRaw("step: exchanging code for token");
        client->GetToken(appId, code, verifier.Verifier(), redirectUri,
            [weakSelf](discordpp::ClientResult r, std::string access, std::string refresh, discordpp::AuthorizationTokenType, int32_t expiresIn, std::string) {
                [weakSelf handleTokens:r access:access refresh:refresh expiresIn:expiresIn];
            });
    });
}

- (void)refreshWithToken:(NSString *)refreshToken {
    if (!_client) return;
    __weak NDDiscord *weakSelf = self;
    _client->RefreshToken(_appId, std::string(refreshToken.UTF8String),
        [weakSelf](discordpp::ClientResult r, std::string access, std::string refresh, discordpp::AuthorizationTokenType, int32_t expiresIn, std::string) {
            [weakSelf handleTokens:r access:access refresh:refresh expiresIn:expiresIn];
        });
}

- (void)connectWithAccessToken:(NSString *)accessToken {
    if (!_client) return;
    auto client = _client;
    __weak NDDiscord *weakSelf = self;
    _client->UpdateToken(discordpp::AuthorizationTokenType::Bearer, std::string(accessToken.UTF8String), [weakSelf, client](discordpp::ClientResult result) {
        NDLogRaw("step: token set");
        if (!result.Successful()) { [weakSelf emit:[@"error: " stringByAppendingString:ND(result.Error())]]; return; }
        if (client->GetStatus() == discordpp::Client::Status::Disconnected) { NDLogRaw("step: connecting"); client->Connect(); }
    });
}

- (void)setActivityDetails:(NSString *)details state:(NSString *)state largeImage:(NSString *)largeImage
                 largeText:(NSString *)largeText start:(int64_t)start end:(int64_t)end {
    if (!_client || _client->GetStatus() != discordpp::Client::Status::Ready) return;
    discordpp::Activity activity;
    activity.SetType(_useListening ? discordpp::ActivityTypes::Listening : discordpp::ActivityTypes::Playing);
    activity.SetStatusDisplayType(discordpp::StatusDisplayTypes::Details);
    if (details.length) activity.SetDetails(std::string(details.UTF8String));
    if (state.length) activity.SetState(std::string(state.UTF8String));
    if (largeImage.length) {
        discordpp::ActivityAssets assets;
        assets.SetLargeImage(std::string(largeImage.UTF8String));
        if (largeText.length) assets.SetLargeText(std::string(largeText.UTF8String));
        activity.SetAssets(assets);
    }
    if (start > 0) {
        discordpp::ActivityTimestamps ts;
        ts.SetStart((uint64_t)start);
        if (end > start) ts.SetEnd((uint64_t)end);
        activity.SetTimestamps(ts);
    }
    NDLogRaw("step: sending presence");
    __weak NDDiscord *weakSelf = self;
    NSString *d = [details copy], *s = [state copy], *li = [largeImage copy], *lt = [largeText copy];
    BOOL triedListening = _useListening;
    _client->UpdateRichPresence(std::move(activity), [weakSelf, d, s, li, lt, start, end, triedListening](discordpp::ClientResult result) {
        NDDiscord *me = weakSelf; if (!me) return;
        if (result.Successful()) { [me emit:@"presence ok"]; return; }
        NSLog(@"[Discord] presence failed: %s", result.Error().c_str());
        [me emit:[@"presence error: " stringByAppendingString:ND(result.Error())]];
        // If "Listening" isn't accepted for this app, fall back to the default activity type once.
        if (triedListening) {
            me->_useListening = NO;
            [me setActivityDetails:d state:s largeImage:li largeText:lt start:start end:end];
        }
    });
}

- (void)clearActivity { if (_client && _client->GetStatus() == discordpp::Client::Status::Ready) _client->ClearRichPresence(); }

- (void)disconnect { if (_client) _client->Disconnect(); }

- (void)tick { discordpp::RunCallbacks(); }

#else

- (void)startWithAppId:(NSString *)appId { [self emit:@"error: this build doesn't include Discord"]; }
- (void)authorize { [self emit:@"error: this build doesn't include Discord"]; }
- (void)connectWithAccessToken:(NSString *)accessToken {}
- (void)refreshWithToken:(NSString *)refreshToken {}
- (void)setActivityDetails:(NSString *)details state:(NSString *)state largeImage:(NSString *)largeImage
                 largeText:(NSString *)largeText start:(int64_t)start end:(int64_t)end {}
- (void)clearActivity {}
- (void)disconnect {}
- (void)tick {}

#endif

@end
