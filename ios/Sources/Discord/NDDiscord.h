#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// Thin Objective-C wrapper around Discord's Social SDK (C++), used from Swift.
/// When the app is built without the SDK, `available` is NO and every call does nothing.
@interface NDDiscord : NSObject

+ (BOOL)available;
/// Path of the log file (SDK messages, steps, and the last crash).
+ (NSString *)logPath;
/// Writes a line to the log (kept across crashes).
+ (void)log:(NSString *)line;
/// Records uncaught exceptions and crash signals into the log.
+ (void)installCrashLogging;
+ (instancetype)shared;

/// "ready", "connecting", "disconnected", or "error: …"
@property (nonatomic, copy, nullable) void (^onStatus)(NSString *status);
/// New tokens after linking or refreshing (save them).
@property (nonatomic, copy, nullable) void (^onTokens)(NSString *accessToken, NSString *refreshToken, NSInteger expiresIn);
/// The access token is about to run out.
@property (nonatomic, copy, nullable) void (^onTokenExpiring)(void);

- (void)startWithAppId:(NSString *)appId;
/// Opens Discord (or the browser) to link the account, then connects.
- (void)authorize;
- (void)connectWithAccessToken:(NSString *)accessToken;
- (void)refreshWithToken:(NSString *)refreshToken;
- (void)setActivityDetails:(NSString *)details
                     state:(nullable NSString *)state
                largeImage:(nullable NSString *)largeImage
                 largeText:(nullable NSString *)largeText
                     start:(int64_t)start
                       end:(int64_t)end;
- (void)clearActivity;
- (void)disconnect;
/// Runs the SDK's pending callbacks; call often (a timer does it).
- (void)tick;

@end

NS_ASSUME_NONNULL_END
